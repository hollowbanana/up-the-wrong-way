import type { GameEventBus } from '../events';

export class FallRecoverySystem {
  public totalFalls = 0;
  public frustration = 0; // 0..100
  public peakAltitude = 0;
  public dazed = false;
  public dazeTimer = 0;
  public recoverTimer = 0;

  private readonly events: GameEventBus;
  private airborneStartY = 0;
  private wasGrounded = true;

  constructor(events: GameEventBus) {
    this.events = events;
  }

  update(
    dt: number,
    altitude: number,
    grounded: boolean,
    gripping: boolean,
    impactSpeedY: number,
    recoverPressed: boolean,
  ): void {
    if (altitude > this.peakAltitude) {
      this.peakAltitude = altitude;
    }

    if (grounded || gripping) {
      if (!this.wasGrounded && grounded) {
        const dropDistance = this.airborneStartY - altitude;
        if (dropDistance >= 4.2 || impactSpeedY >= 12.5) {
          this.triggerHardFall(dropDistance);
        }
      }
      this.airborneStartY = altitude;
    } else if (this.wasGrounded) {
      this.airborneStartY = altitude;
    } else if (altitude > this.airborneStartY) {
      this.airborneStartY = altitude;
    }

    this.wasGrounded = grounded || gripping;

    if (this.dazed) {
      // Pressing R accelerates balance recovery
      const speed = recoverPressed ? 3.0 : 1.0;
      this.dazeTimer -= dt * speed;
      if (recoverPressed) {
        this.events.emit('player:recover');
      }
      if (this.dazeTimer <= 0) {
        this.dazed = false;
        this.dazeTimer = 0;
        this.recoverTimer = 0.55;
        this.events.emit('player:recover');
        this.events.emit('status:banner', null);
      }
    } else if (this.recoverTimer > 0) {
      this.recoverTimer = Math.max(0, this.recoverTimer - dt);
    } else if (recoverPressed) {
      // Quick manual balance stabilization
      this.recoverTimer = 0.35;
      this.events.emit('player:recover');
    }
  }

  triggerHardFall(dropDistance: number): void {
    this.totalFalls += 1;
    this.frustration = Math.min(100, this.frustration + Math.min(28, 10 + dropDistance * 2.5));
    this.dazed = true;
    this.dazeTimer = 1.8;
    this.events.emit('player:fall_daze', dropDistance, this.totalFalls);
    this.events.emit(
      'status:banner',
      `HARD FALL (-${dropDistance.toFixed(1)}m) — PRESS R TO RECOVER BALANCE`,
    );
  }

  reset(): void {
    this.dazed = false;
    this.dazeTimer = 0;
    this.recoverTimer = 0;
    this.wasGrounded = true;
  }
}
