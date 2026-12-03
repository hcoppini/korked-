import './style.css';
import { GameApp } from './game/GameApp.js';

window.addEventListener('DOMContentLoaded', () => {
  const container = document.getElementById('canvas-container');
  if (container) {
    new GameApp(container);
  }
});
