import './style.css';
import { GameApp } from './game/GameApp.js';
import { pokiService } from './engine/poki/PokiService.js';

window.addEventListener('DOMContentLoaded', async () => {
  await pokiService.init();
  const container = document.getElementById('canvas-container');
  if (container) {
    new GameApp(container);
  }
  pokiService.gameLoadingFinished();
});
