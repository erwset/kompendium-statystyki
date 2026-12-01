// Punkt startowy: style i powłoka aplikacji (src/shell/app.ts), potem tryb offline (src/shell/pwa.ts).
import './styles/tokens.css';
import './styles/base.css';
import './styles/shell.css';
import './styles/scene.css';
import './styles/player.css';
import './styles/tasks.css';
import './styles/pwa.css';
import { startApp } from './shell/app';
import { initPwa } from './shell/pwa';

const root = document.getElementById('app');
if (root) startApp(root);
initPwa();
