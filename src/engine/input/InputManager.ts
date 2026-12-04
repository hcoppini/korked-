export interface InputManagerOptions {
  sensitivity?: number;
  spikeClamp?: number;
}

export class InputManager {
  public keys: Set<string> = new Set();
  public mouseDeltaX: number = 0;
  public mouseDeltaY: number = 0;
  public isLocked: boolean = false;

  private element: HTMLElement;
  private readonly touchMode: boolean;
  private touchActive: boolean = false;
  private pointerLocked: boolean = false;
  private fallbackActive: boolean = false;
  private sensitivity: number = 1.0;
  private spikeClamp: number = 120;
  private ignoreNextMove: boolean = false;
  private justPressed: Set<string> = new Set();
  private disposed: boolean = false;

  private onShootCallbacks: Set<() => void> = new Set();
  private onShootReleaseCallbacks: Set<() => void> = new Set();
  private onAltFireCallbacks: Set<() => void> = new Set();
  private onAltFireReleaseCallbacks: Set<() => void> = new Set();
  private onRawMouseDownCallbacks: Set<(button: number) => void> = new Set();
  private onLockChangeCallbacks: Set<(locked: boolean) => void> = new Set();
  private keyActionCallbacks: Map<string, Set<() => void>> = new Map();
  private leftMouseDown: boolean = false;
  private rightMouseDown: boolean = false;
  private virtualFireDown: boolean = false;
  private virtualRailgunDown: boolean = false;
  private virtualMoveX: number = 0;
  private virtualMoveY: number = 0;
  private justPressedMouse: Set<number> = new Set();
  private wheelDelta: number = 0;

  constructor(element: HTMLElement, options?: InputManagerOptions) {
    this.element = element;
    this.touchMode = InputManager.detectTouchDevice();

    if (options?.sensitivity !== undefined) {
      this.setSensitivity(options.sensitivity);
    }
    if (
      options?.spikeClamp !== undefined &&
      Number.isFinite(options.spikeClamp) &&
      options.spikeClamp > 0
    ) {
      this.spikeClamp = options.spikeClamp;
    }

    this.setupListeners();
  }

  private static detectTouchDevice(): boolean {
    const hasWindow = typeof window !== 'undefined';
    const hasNavigator = typeof navigator !== 'undefined';
    return (
      (hasWindow && 'ontouchstart' in window) ||
      (hasNavigator && navigator.maxTouchPoints > 0) ||
      (hasWindow && Boolean(window.matchMedia?.('(pointer: coarse)').matches))
    );
  }

  private setupListeners(): void {
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
    window.addEventListener('wheel', this.handleWheel, { passive: false });
    window.addEventListener('contextmenu', this.handleContextMenu);
    window.addEventListener('blur', this.handleWindowBlur);

    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    document.addEventListener('pointerlockerror', this.handlePointerLockError);
    document.addEventListener('mousemove', this.handleMouseMove);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
  }

  private isTextInputType(type: string | undefined): boolean {
    const normalized = (type ?? 'text').toLowerCase();
    return (
      normalized === 'text' ||
      normalized === 'search' ||
      normalized === 'url' ||
      normalized === 'tel' ||
      normalized === 'email' ||
      normalized === 'password' ||
      normalized === 'number'
    );
  }

  private clearInputState(): void {
    const wasLeftDown = this.leftMouseDown || this.virtualFireDown;
    const wasRightDown = this.rightMouseDown || this.virtualRailgunDown;
    this.keys.clear();
    this.justPressed.clear();
    this.justPressedMouse.clear();
    this.mouseDeltaX = 0;
    this.mouseDeltaY = 0;
    this.wheelDelta = 0;
    this.leftMouseDown = false;
    this.rightMouseDown = false;
    this.virtualFireDown = false;
    this.virtualRailgunDown = false;
    this.virtualMoveX = 0;
    this.virtualMoveY = 0;
    if (wasRightDown) {
      for (const cb of this.onAltFireReleaseCallbacks) {
        cb();
      }
    }
    if (wasLeftDown) {
      for (const cb of this.onShootReleaseCallbacks) {
        cb();
      }
    }
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (this.disposed) return;

    const target = e.target as HTMLElement | null;
    const tag = target?.tagName ? target.tagName.toUpperCase() : '';
    const isFormControl = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    const isEditableText =
      (tag === 'INPUT' && this.isTextInputType((target as HTMLInputElement).type)) ||
      tag === 'TEXTAREA' ||
      tag === 'SELECT' ||
      Boolean(target?.isContentEditable);

    if (
      e.code === 'Space' ||
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight'
    ) {
      if (this.isActive() || !isFormControl) {
        e.preventDefault();
      }
    }

    if (!this.isActive()) {
      if (
        !isEditableText &&
        !e.repeat &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !isFormControl
      ) {
        const callbacks = this.keyActionCallbacks.get(e.code);
        if (callbacks) {
          for (const cb of callbacks) {
            cb();
          }
        }
      }
      return;
    }

    const wasAlreadyDown = this.keys.has(e.code);
    this.keys.add(e.code);

    if (!e.repeat && !wasAlreadyDown) {
      this.justPressed.add(e.code);
      if (!e.ctrlKey && !e.metaKey && !e.altKey && !isFormControl) {
        const callbacks = this.keyActionCallbacks.get(e.code);
        if (callbacks) {
          for (const cb of callbacks) {
            cb();
          }
        }
      }
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    if (this.disposed) return;
    this.keys.delete(e.code);
  };

  private handlePointerLockChange = (): void => {
    if (this.disposed) return;
    const wasLocked = this.pointerLocked;
    this.pointerLocked = document.pointerLockElement === this.element;
    this.isLocked = this.pointerLocked;

    if (this.pointerLocked && !wasLocked) {
      this.clearInputState();
      this.ignoreNextMove = true;
    } else if (!this.pointerLocked) {
      this.ignoreNextMove = false;
      this.clearInputState();
    }

    if (this.pointerLocked !== wasLocked) {
      for (const cb of this.onLockChangeCallbacks) {
        cb(this.pointerLocked);
      }
    }
  };

  private handlePointerLockError = (): void => {
    if (this.disposed) return;
    const wasLocked = this.pointerLocked;
    this.pointerLocked = document.pointerLockElement === this.element;
    this.isLocked = this.pointerLocked;
    this.ignoreNextMove = false;
    this.clearInputState();

    if (this.pointerLocked !== wasLocked) {
      for (const cb of this.onLockChangeCallbacks) {
        cb(this.pointerLocked);
      }
    }
  };

  private accumulateLookDelta(rawX: number, rawY: number): void {
    const clampedX = Math.max(-this.spikeClamp, Math.min(this.spikeClamp, rawX));
    const clampedY = Math.max(-this.spikeClamp, Math.min(this.spikeClamp, rawY));

    this.mouseDeltaX = Math.max(
      -this.spikeClamp,
      Math.min(this.spikeClamp, this.mouseDeltaX + clampedX)
    );
    this.mouseDeltaY = Math.max(
      -this.spikeClamp,
      Math.min(this.spikeClamp, this.mouseDeltaY + clampedY)
    );
  }

  private handleMouseMove = (e: MouseEvent): void => {
    if (this.disposed || !this.isActive()) return;

    const rawX = e.movementX;
    const rawY = e.movementY;
    if (!Number.isFinite(rawX) || !Number.isFinite(rawY)) return;

    if (this.ignoreNextMove) {
      this.ignoreNextMove = false;
      if (Math.abs(rawX) > this.spikeClamp || Math.abs(rawY) > this.spikeClamp) {
        return;
      }
    }

    this.accumulateLookDelta(rawX, rawY);
  };

  private handleWheel = (e: WheelEvent): void => {
    if (this.disposed || !this.isActive()) return;
    if (Number.isFinite(e.deltaY) && e.deltaY !== 0) {
      this.wheelDelta += e.deltaY;
    }
    e.preventDefault();
  };

  private handleContextMenu = (e: MouseEvent): void => {
    if (this.disposed || !this.isActive()) return;
    e.preventDefault();
  };

  private handleMouseDown = (e: MouseEvent): void => {
    if (this.disposed) return;
    if (e.button !== 0 && e.button !== 1 && e.button !== 2 && e.button !== 3 && e.button !== 4) {
      return;
    }

    const target = e.target as Element | null;
    if (target && typeof target.closest === 'function') {
      if (
        !this.pointerLocked &&
        target.closest(
          'button, input, select, a, #blocker, #title-screen, #pause-menu, #settings-drawer, #wardrobe-drawer, #death-screen'
        )
      ) {
        return;
      }
    }

    for (const cb of this.onRawMouseDownCallbacks) {
      cb(e.button);
    }

    if (!this.isActive()) return;

    if (e.button === 1 || e.button === 3 || e.button === 4) {
      e.preventDefault();
      this.justPressedMouse.add(e.button);
      return;
    }

    if (e.button === 2) {
      this.rightMouseDown = true;
      this.justPressedMouse.add(2);
      for (const cb of this.onAltFireCallbacks) {
        cb();
      }
      return;
    }

    this.leftMouseDown = true;
    this.justPressedMouse.add(0);
    for (const cb of this.onShootCallbacks) {
      cb();
    }
  };

  private handleMouseUp = (e: MouseEvent): void => {
    if (this.disposed) return;
    if (e.button === 2) {
      const wasDown = this.rightMouseDown;
      this.rightMouseDown = false;
      if (wasDown && !this.virtualRailgunDown) {
        for (const cb of this.onAltFireReleaseCallbacks) {
          cb();
        }
      }
      return;
    }
    if (e.button === 0) {
      const wasDown = this.leftMouseDown;
      this.leftMouseDown = false;
      if (wasDown && !this.virtualFireDown) {
        for (const cb of this.onShootReleaseCallbacks) {
          cb();
        }
      }
    }
  };

  private handleWindowBlur = (): void => {
    if (this.disposed) return;
    this.clearInputState();
  };

  private handleVisibilityChange = (): void => {
    if (this.disposed) return;
    if (document.hidden) {
      this.clearInputState();
    }
  };

  public isTouchDevice(): boolean {
    return this.touchMode;
  }

  public requestLock(): void {
    if (this.disposed || this.touchMode) return;
    try {
      const maybePromise = this.element.requestPointerLock?.() as unknown;
      if (
        maybePromise &&
        typeof (maybePromise as Promise<unknown>).catch === 'function'
      ) {
        (maybePromise as Promise<unknown>).catch(() => {});
      }
    } catch {
      // Ignore pointer lock rejection in headless or restricted contexts
    }
  }

  public isPointerLocked(): boolean {
    return this.pointerLocked;
  }

  private syncModeTransition(wasActive: boolean, nextEnabled: boolean): void {
    if (nextEnabled) {
      if (!wasActive) {
        this.clearInputState();
      } else {
        this.mouseDeltaX = 0;
        this.mouseDeltaY = 0;
      }
      this.ignoreNextMove = false;
    } else if (!this.isActive()) {
      this.clearInputState();
    }
  }

  public setFallbackActive(active: boolean): void {
    if (this.disposed) return;
    const wasActive = this.isActive();
    this.fallbackActive = Boolean(active);
    this.syncModeTransition(wasActive, this.fallbackActive);
  }

  public setTouchGameplayActive(active: boolean): void {
    if (this.disposed) return;
    const wasActive = this.isActive();
    this.touchActive = Boolean(active);
    this.syncModeTransition(wasActive, this.touchActive);
  }

  public isActive(): boolean {
    return this.pointerLocked || this.fallbackActive || (this.touchMode && this.touchActive);
  }

  public setVirtualMoveAxes(x: number, y: number): void {
    if (this.disposed) return;
    this.virtualMoveX = Number.isFinite(x) ? Math.max(-1, Math.min(1, x)) : 0;
    this.virtualMoveY = Number.isFinite(y) ? Math.max(-1, Math.min(1, y)) : 0;
  }

  public getMoveAxes(): { x: number; y: number } {
    let x = this.virtualMoveX;
    let y = this.virtualMoveY;
    if (this.keys.has('KeyD')) x += 1;
    if (this.keys.has('KeyA')) x -= 1;
    if (this.keys.has('KeyW')) y += 1;
    if (this.keys.has('KeyS')) y -= 1;
    return {
      x: Math.max(-1, Math.min(1, x)),
      y: Math.max(-1, Math.min(1, y)),
    };
  }

  public setVirtualFire(down: boolean): void {
    if (this.disposed) return;
    const next = Boolean(down);
    if (next === this.virtualFireDown) return;
    this.virtualFireDown = next;
    if (next) {
      this.justPressedMouse.add(0);
      for (const cb of this.onShootCallbacks) {
        cb();
      }
    } else if (!this.leftMouseDown) {
      for (const cb of this.onShootReleaseCallbacks) {
        cb();
      }
    }
  }

  public setVirtualRailgun(down: boolean): void {
    if (this.disposed) return;
    const next = Boolean(down);
    if (next === this.virtualRailgunDown) return;
    this.virtualRailgunDown = next;
    if (next) {
      this.justPressedMouse.add(2);
      for (const cb of this.onAltFireCallbacks) {
        cb();
      }
    } else if (!this.rightMouseDown) {
      for (const cb of this.onAltFireReleaseCallbacks) {
        cb();
      }
    }
  }

  private triggerVirtualKeyPress(code: string): void {
    if (this.disposed) return;
    this.justPressed.add(code);
    const callbacks = this.keyActionCallbacks.get(code);
    if (callbacks) {
      for (const cb of callbacks) {
        cb();
      }
    }
  }

  public triggerVirtualJump(): void {
    this.triggerVirtualKeyPress('Space');
  }

  public triggerVirtualSlide(): void {
    this.triggerVirtualKeyPress('ShiftLeft');
  }

  public triggerVirtualQuickShiv(): void {
    this.triggerVirtualKeyPress('KeyF');
  }

  public triggerVirtualSwap(): void {
    this.triggerVirtualKeyPress('KeyQ');
  }

  public addTouchLookDelta(dx: number, dy: number): void {
    if (this.disposed) return;
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
    this.accumulateLookDelta(dx, dy);
  }

  public onShoot(callback: () => void): void {
    if (this.disposed) return;
    this.onShootCallbacks.add(callback);
  }

  public onShootRelease(callback: () => void): void {
    if (this.disposed) return;
    this.onShootReleaseCallbacks.add(callback);
  }

  public onAltFire(callback: () => void): void {
    if (this.disposed) return;
    this.onAltFireCallbacks.add(callback);
  }

  public onAltFireRelease(callback: () => void): void {
    if (this.disposed) return;
    this.onAltFireReleaseCallbacks.add(callback);
  }

  public onRawMouseDown(callback: (button: number) => void): void {
    if (this.disposed) return;
    this.onRawMouseDownCallbacks.add(callback);
  }

  public isLeftMouseDown(): boolean {
    return this.leftMouseDown || this.virtualFireDown;
  }

  public isRightMouseDown(): boolean {
    return this.rightMouseDown || this.virtualRailgunDown;
  }

  public wasMousePressed(button: number): boolean {
    return this.justPressedMouse.has(button);
  }

  public consumeMousePress(button: number): boolean {
    if (!this.justPressedMouse.has(button)) return false;
    this.justPressedMouse.delete(button);
    return true;
  }

  public consumeLeftMousePress(): boolean {
    return this.consumeMousePress(0);
  }

  public consumeMiddleMousePress(): boolean {
    const mid = this.consumeMousePress(1);
    const mouse4 = this.consumeMousePress(3);
    return mid || mouse4;
  }

  public consumeWheelDelta(): number {
    const delta = this.wheelDelta;
    this.wheelDelta = 0;
    return delta;
  }

  public onLockChange(callback: (locked: boolean) => void): void {
    if (this.disposed) return;
    this.onLockChangeCallbacks.add(callback);
  }

  public onKeyAction(code: string, callback: () => void): void {
    if (this.disposed) return;
    let set = this.keyActionCallbacks.get(code);
    if (!set) {
      set = new Set();
      this.keyActionCallbacks.set(code, set);
    }
    set.add(callback);
  }

  public consumeDeltas(): { dx: number; dy: number; x: number; y: number } {
    const dx = this.mouseDeltaX * this.sensitivity;
    const dy = this.mouseDeltaY * this.sensitivity;
    this.mouseDeltaX = 0;
    this.mouseDeltaY = 0;
    return { dx, dy, x: dx, y: dy };
  }

  public setSensitivity(value: number): void {
    if (!Number.isFinite(value)) return;
    this.sensitivity = Math.max(0.1, Math.min(5.0, value));
  }

  public getSensitivity(): number {
    return this.sensitivity;
  }

  public isKeyDown(code: string): boolean {
    return this.keys.has(code);
  }

  public wasKeyPressed(code: string): boolean {
    return this.justPressed.has(code);
  }

  public consumeKeyPress(code: string): boolean {
    if (!this.justPressed.has(code)) return false;
    this.justPressed.delete(code);
    return true;
  }

  public endFrame(): void {
    this.justPressed.clear();
    this.justPressedMouse.clear();
    this.wheelDelta = 0;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mouseup', this.handleMouseUp);
    window.removeEventListener('wheel', this.handleWheel);
    window.removeEventListener('contextmenu', this.handleContextMenu);
    window.removeEventListener('blur', this.handleWindowBlur);

    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    document.removeEventListener('pointerlockerror', this.handlePointerLockError);
    document.removeEventListener('mousemove', this.handleMouseMove);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);

    this.clearInputState();
    this.onShootCallbacks.clear();
    this.onShootReleaseCallbacks.clear();
    this.onAltFireCallbacks.clear();
    this.onAltFireReleaseCallbacks.clear();
    this.onRawMouseDownCallbacks.clear();
    this.onLockChangeCallbacks.clear();
    this.keyActionCallbacks.clear();
  }
}
