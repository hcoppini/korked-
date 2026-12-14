import assert from 'node:assert/strict';
import WebSocket from 'ws';
import type {
  ClientToServerMessage,
  ServerToClientMessage,
} from '../src/shared/MultiplayerTypes.js';
import { createMultiplayerServer } from './index.js';

class TestClient {
  public ws: WebSocket;
  public playerId = '';
  private queue: ServerToClientMessage[] = [];
  private waiters: Array<{
    predicate: (m: ServerToClientMessage) => boolean;
    resolve: (m: ServerToClientMessage) => void;
    reject: (err: Error) => void;
    timer: ReturnType<typeof setTimeout>;
  }> = [];

  constructor(url: string) {
    this.ws = new WebSocket(url);
    this.ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString()) as ServerToClientMessage;
      for (let i = 0; i < this.waiters.length; i++) {
        const w = this.waiters[i];
        if (w.predicate(msg)) {
          this.waiters.splice(i, 1);
          clearTimeout(w.timer);
          w.resolve(msg);
          return;
        }
      }
      this.queue.push(msg);
    });
  }

  public async ready(name: string): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      this.ws.once('open', () => resolve());
      this.ws.once('error', reject);
    });
    const welcome = await this.waitFor((m) => m.type === 'welcome');
    assert.equal(welcome.type, 'welcome');
    this.playerId = welcome.playerId;
    this.send({
      type: 'hello',
      name,
      wardrobe: {
        popgun: 'classic_bottle',
        shiv: 'classic_toothpick',
        wingBling: 'none',
      },
    });
  }

  public send(msg: ClientToServerMessage): void {
    this.ws.send(JSON.stringify(msg));
  }

  public waitFor<T extends ServerToClientMessage['type']>(
    predicate: (m: ServerToClientMessage) => boolean,
    timeoutMs = 6000
  ): Promise<Extract<ServerToClientMessage, { type: T }> | ServerToClientMessage> {
    for (let i = 0; i < this.queue.length; i++) {
      if (predicate(this.queue[i])) {
        return Promise.resolve(this.queue.splice(i, 1)[0]);
      }
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const idx = this.waiters.findIndex((w) => w.resolve === resolve);
        if (idx >= 0) this.waiters.splice(idx, 1);
        reject(new Error(`Timed out waiting for message after ${timeoutMs}ms`));
      }, timeoutMs);
      this.waiters.push({ predicate, resolve, reject, timer });
    });
  }

  public close(): void {
    this.ws.close();
  }
}

async function runTests(): Promise<void> {
  const srv = await createMultiplayerServer(0);
  const url = `ws://127.0.0.1:${srv.port}/ws`;
  console.log(`[TEST] Server started on ${url}`);

  const clientA = new TestClient(url);
  const clientB = new TestClient(url);

  try {
    await Promise.all([clientA.ready('AcePigeon'), clientB.ready('RivalDove')]);
    console.log('[PASS] Both clients connected and received welcome IDs');

    // 1. Private 1v1 Duel Room on venice_duel
    clientA.send({
      type: 'room:create',
      config: {
        name: 'Secret Venice 1v1',
        visibility: 'private',
        mode: '1v1',
        mapId: 'venice_duel',
        scoreLimit: 1,
      },
    });
    const created = await clientA.waitFor((m) => m.type === 'room:state');
    assert.equal(created.type, 'room:state');
    assert.equal(created.room.code.length, 6);
    assert.equal(created.room.config.mode, '1v1');
    assert.equal(created.room.config.mapId, 'venice_duel');
    assert.equal(created.room.config.visibility, 'private');
    const code = created.room.code;
    console.log(`[PASS] Private 1v1 room created with code ${code} on venice_duel`);

    // 2. Verify private room is NOT in public room list
    clientB.send({ type: 'rooms:list' });
    const list1 = await clientB.waitFor((m) => m.type === 'rooms:list_result');
    assert.equal(list1.type, 'rooms:list_result');
    assert.equal(list1.rooms.length, 0);
    console.log('[PASS] Private room hidden from public room browser');

    // 3. Join private room by 6-char code
    clientB.send({ type: 'room:join', code });
    const joinedB = await clientB.waitFor((m) => m.type === 'room:state');
    assert.equal(joinedB.type, 'room:state');
    assert.equal(joinedB.room.players.length, 2);
    const teams = new Set(joinedB.room.players.map((p) => p.team));
    assert.ok(teams.has('red') && teams.has('blue'), '1v1 players must be assigned red and blue');
    console.log('[PASS] Client B joined private room by code and was auto-assigned opposing team');

    // 4. Start 1v1 match -> countdown -> round_start -> ricochet kill -> match_end
    clientA.send({ type: 'room:start' });
    const cd = await clientA.waitFor((m) => m.type === 'match:countdown');
    assert.equal(cd.type, 'match:countdown');
    const rs = await clientA.waitFor((m) => m.type === 'match:round_start', 6000);
    assert.equal(rs.type, 'match:round_start');
    assert.equal(rs.roundNumber, 1);
    assert.equal(rs.spawns.length, 2);
    console.log('[PASS] 1v1 countdown completed and Round 1 started with 2 symmetrical spawns');

    clientA.send({
      type: 'combat:hit',
      victimId: clientB.playerId,
      source: 'ricochet',
      bounceCount: 1,
      hitX: 0,
      hitY: 1,
      hitZ: 0,
    });
    const killMsg = await clientB.waitFor((m) => m.type === 'combat:kill');
    assert.equal(killMsg.type, 'combat:kill');
    assert.equal(killMsg.event.killerId, clientA.playerId);
    assert.equal(killMsg.event.victimId, clientB.playerId);
    assert.equal(killMsg.event.source, 'ricochet');

    const endMsg = await clientA.waitFor((m) => m.type === 'match:end');
    assert.equal(endMsg.type, 'match:end');
    assert.equal(endMsg.winnerTeam, 'red');
    console.log('[PASS] Authoritative 1-hit ricochet kill & 1v1 match completion verified');

    // 5. Return to lobby, switch to 2v2 on newyork_duel, add 2 bots, verify cap=4
    clientA.send({ type: 'room:return_lobby' });
    await clientA.waitFor((m) => m.type === 'room:state' && m.room.state === 'lobby');

    clientA.send({
      type: 'room:update_config',
      patch: { mode: '2v2', mapId: 'newyork_duel', visibility: 'public' },
    });
    const updated2v2 = await clientA.waitFor(
      (m) => m.type === 'room:state' && m.room.config.mode === '2v2'
    );
    assert.equal(updated2v2.type, 'room:state');
    assert.equal(updated2v2.room.config.mapId, 'newyork_duel');
    assert.equal(updated2v2.room.maxPlayers, 4);

    clientA.send({ type: 'room:add_bot' });
    await clientA.waitFor((m) => m.type === 'room:state' && m.room.players.length === 3);
    clientA.send({ type: 'room:add_bot' });
    const full2v2 = await clientA.waitFor(
      (m) => m.type === 'room:state' && m.room.players.length === 4
    );
    assert.equal(full2v2.type, 'room:state');
    assert.equal(full2v2.room.players.length, 4);

    // 5th bot should be rejected
    clientA.send({ type: 'room:add_bot' });
    const fullErr = await clientA.waitFor((m) => m.type === 'room:error');
    assert.equal(fullErr.type, 'room:error');
    console.log('[PASS] 2v2 mode on newyork_duel + bot backfill + 4-player cap verified');

    // 6. Public room listing check
    clientB.send({ type: 'rooms:list' });
    const list2 = await clientB.waitFor((m) => m.type === 'rooms:list_result');
    assert.equal(list2.type, 'rooms:list_result');
    assert.equal(list2.rooms.length, 1);
    assert.equal(list2.rooms[0].mode, '2v2');
    assert.equal(list2.rooms[0].mapId, 'newyork_duel');
    assert.equal(list2.rooms[0].playerCount, 4);
    console.log('[PASS] Public room browser returns updated public room metadata');

    // 7. FFA & TDM config check
    clientA.send({ type: 'room:update_config', patch: { mode: 'ffa', mapId: 'paris' } });
    const ffaState = await clientA.waitFor(
      (m) => m.type === 'room:state' && m.room.config.mode === 'ffa'
    );
    assert.equal(ffaState.type, 'room:state');
    assert.equal(ffaState.room.maxPlayers, 8);
    assert.ok(ffaState.room.players.every((p) => p.team === 'none'));

    clientA.send({ type: 'room:update_config', patch: { mode: 'tdm', mapId: 'venice' } });
    const tdmState = await clientA.waitFor(
      (m) => m.type === 'room:state' && m.room.config.mode === 'tdm'
    );
    assert.equal(tdmState.type, 'room:state');
    assert.equal(tdmState.room.maxPlayers, 8);
    assert.ok(tdmState.room.players.every((p) => p.team === 'red' || p.team === 'blue'));
    console.log('[PASS] FFA (8p) and TDM (4v4) transitions and team balancing verified');

    console.log('\nALL MULTIPLAYER INTEGRATION TESTS PASSED!');
  } finally {
    clientA.close();
    clientB.close();
    await srv.close();
  }
}

runTests().catch((err) => {
  console.error('[FAIL] Integration test failed:', err);
  process.exit(1);
});
