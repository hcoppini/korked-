export function audioSpyInitScript() {
  return () => {
    if (window.__DOVE_AUDIO_SPY__) return;

    const spyState = {
      contextsCreated: 0,
      resumesCalled: 0,
      lastState: 'none',
      compressorsCreated: 0,
      compressorConnectedToDest: false,
      gains: [],
      gainMap: new Map(),
      connections: [],
      oscillators: [],
      bufferSources: [],
      nextNodeId: 1,
    };

    const nodeIds = new WeakMap();
    const getId = (node) => {
      if (!node || typeof node !== 'object') return -1;
      if (!nodeIds.has(node)) {
        nodeIds.set(node, spyState.nextNodeId++);
      }
      return nodeIds.get(node);
    };

    const origConnect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (dest, ...rest) {
      try {
        const srcId = getId(this);
        const isDest = dest && typeof AudioDestinationNode !== 'undefined' && dest instanceof AudioDestinationNode;
        const destId = isDest ? 'DESTINATION' : getId(dest);
        spyState.connections.push({ srcId, destId, srcType: this.constructor?.name || 'Node' });

        if (this.constructor?.name === 'DynamicsCompressorNode' && isDest) {
          spyState.compressorConnectedToDest = true;
        }
        // Track if any GainNode feeds destination or compressor
        if (spyState.gainMap.has(srcId)) {
          const gInfo = spyState.gainMap.get(srcId);
          if (isDest) gInfo.connectedToDest = true;
          if (dest && dest.constructor?.name === 'DynamicsCompressorNode') {
            gInfo.connectedToCompressor = true;
          }
        }
      } catch {
        // Never break host AudioNode behavior
      }
      return origConnect.call(this, dest, ...rest);
    };

    const wrapAudioParam = (param, onChange) => {
      if (!param) return;
      const origSetValueAtTime = param.setValueAtTime?.bind(param);
      const origLinearRamp = param.linearRampToValueAtTime?.bind(param);
      const origExpRamp = param.exponentialRampToValueAtTime?.bind(param);
      const origSetTarget = param.setTargetAtTime?.bind(param);

      if (origSetValueAtTime) {
        param.setValueAtTime = (v, t) => {
          onChange('setValueAtTime', v, t);
          return origSetValueAtTime(v, t);
        };
      }
      if (origLinearRamp) {
        param.linearRampToValueAtTime = (v, t) => {
          onChange('linearRampToValueAtTime', v, t);
          return origLinearRamp(v, t);
        };
      }
      if (origExpRamp) {
        param.exponentialRampToValueAtTime = (v, t) => {
          onChange('exponentialRampToValueAtTime', v, t);
          return origExpRamp(v, t);
        };
      }
      if (origSetTarget) {
        param.setTargetAtTime = (v, t, tc) => {
          onChange('setTargetAtTime', v, t);
          return origSetTarget(v, t, tc);
        };
      }
    };

    const findUpstreamPeakGain = (sourceNodeId) => {
      let maxGain = 0;
      const visited = new Set([sourceNodeId]);
      const queue = [{ id: sourceNodeId, depth: 0 }];
      while (queue.length > 0) {
        const { id, depth } = queue.shift();
        if (depth >= 4) continue;
        const outgoing = spyState.connections.filter((c) => c.srcId === id);
        for (const edge of outgoing) {
          if (visited.has(edge.destId)) continue;
          visited.add(edge.destId);
          const gInfo = spyState.gainMap.get(edge.destId);
          if (gInfo) {
            const val = gInfo.peakScheduled > 0 ? gInfo.peakScheduled : gInfo.lastKnownValue;
            if (val > maxGain) maxGain = val;
            continue;
          }
          if (typeof edge.destId === 'number' && edge.destId > 0) {
            queue.push({ id: edge.destId, depth: depth + 1 });
          }
        }
      }
      return maxGain;
    };

    const patchContextProto = (Ctor) => {
      if (!Ctor || Ctor.__dovePatched) return;
      Ctor.__dovePatched = true;

      const Wrapped = function (...args) {
        const ctx = new Ctor(...args);
        spyState.contextsCreated++;
        spyState.lastState = ctx.state;

        const origResume = ctx.resume.bind(ctx);
        ctx.resume = async () => {
          spyState.resumesCalled++;
          const r = await origResume();
          spyState.lastState = ctx.state;
          return r;
        };

        const origComp = ctx.createDynamicsCompressor.bind(ctx);
        ctx.createDynamicsCompressor = () => {
          const comp = origComp();
          getId(comp);
          spyState.compressorsCreated++;
          return comp;
        };

        const origGain = ctx.createGain.bind(ctx);
        ctx.createGain = () => {
          const g = origGain();
          const id = getId(g);
          const info = {
            id,
            createdAt: performance.now(),
            lastKnownValue: g.gain.value,
            peakScheduled: g.gain.value,
            connectedToDest: false,
            connectedToCompressor: false,
            history: [{ op: 'init', value: g.gain.value }],
            getLiveValue: () => g.gain.value,
          };
          spyState.gainMap.set(id, info);
          spyState.gains.push(info);

          wrapAudioParam(g.gain, (op, value) => {
            info.lastKnownValue = value;
            if (value > info.peakScheduled) info.peakScheduled = value;
            info.history.push({ op, value, at: performance.now() });
          });
          return g;
        };

        const origOsc = ctx.createOscillator.bind(ctx);
        ctx.createOscillator = () => {
          const osc = origOsc();
          const id = getId(osc);
          const rec = {
            id,
            createdAt: performance.now(),
            type: osc.type,
            initialFreq: osc.frequency.value,
            freqValues: [],
            startedAt: null,
            upstreamGain: 0,
          };
          spyState.oscillators.push(rec);

          wrapAudioParam(osc.frequency, (op, value) => {
            rec.freqValues.push({ op, value });
          });

          const origStart = osc.start.bind(osc);
          osc.start = (when = 0) => {
            rec.type = osc.type;
            rec.initialFreq = osc.frequency.value;
            rec.startedAt = performance.now();
            rec.upstreamGain = findUpstreamPeakGain(id);
            return origStart(when);
          };
          return osc;
        };

        const origBuf = ctx.createBufferSource.bind(ctx);
        ctx.createBufferSource = () => {
          const src = origBuf();
          const id = getId(src);
          const rec = {
            id,
            createdAt: performance.now(),
            startedAt: null,
            upstreamGain: 0,
          };
          spyState.bufferSources.push(rec);
          const origStart = src.start.bind(src);
          src.start = (when = 0, offset, duration) => {
            rec.startedAt = performance.now();
            rec.upstreamGain = findUpstreamPeakGain(id);
            return origStart(when, offset, duration);
          };
          return src;
        };

        ctx.addEventListener?.('statechange', () => {
          spyState.lastState = ctx.state;
        });

        return ctx;
      };
      Wrapped.prototype = Ctor.prototype;
      return Wrapped;
    };

    if (window.AudioContext) {
      window.AudioContext = patchContextProto(window.AudioContext);
    }
    if (window.webkitAudioContext) {
      window.webkitAudioContext = patchContextProto(window.webkitAudioContext);
    }

    window.__DOVE_AUDIO_SPY__ = {
      snapshot() {
        const masterBusGains = spyState.gains
          .filter((g) => g.connectedToDest || g.connectedToCompressor)
          .map((g) => ({
            id: g.id,
            liveValue: g.getLiveValue(),
            lastKnownValue: g.lastKnownValue,
            connectedToDest: g.connectedToDest,
            connectedToCompressor: g.connectedToCompressor,
          }));

        return {
          contextsCreated: spyState.contextsCreated,
          resumesCalled: spyState.resumesCalled,
          lastState: spyState.lastState,
          compressorsCreated: spyState.compressorsCreated,
          compressorConnectedToDest: spyState.compressorConnectedToDest,
          masterBusGains,
          oscillatorCount: spyState.oscillators.length,
          bufferSourceCount: spyState.bufferSources.length,
          oscillators: spyState.oscillators.slice(-80).map((o) => ({
            id: o.id,
            type: o.type,
            initialFreq: o.initialFreq,
            freqValues: o.freqValues,
            startedAt: o.startedAt,
            upstreamGain: Math.max(o.upstreamGain, findUpstreamPeakGain(o.id)),
          })),
          bufferSources: spyState.bufferSources.slice(-80).map((b) => ({
            id: b.id,
            startedAt: b.startedAt,
            upstreamGain: Math.max(b.upstreamGain, findUpstreamPeakGain(b.id)),
          })),
        };
      },
      resetEvents() {
        spyState.oscillators.length = 0;
        spyState.bufferSources.length = 0;
      },
    };
  };
}
