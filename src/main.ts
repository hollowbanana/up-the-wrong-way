import { GameApp } from './GameApp';

async function bootstrap(): Promise<void> {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  if (!canvas) {
    throw new Error('Missing #game-canvas element');
  }
  const app = new GameApp(canvas);
  await app.init();
}

void bootstrap().catch((err) => {
  console.error('[UP THE WRONG WAY] Initialization failed:', err);
});
