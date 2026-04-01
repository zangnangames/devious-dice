import './styles.css';
import { DiceApp } from './app/DiceApp';

const root = document.querySelector<HTMLDivElement>('#app');

if (!root) {
  throw new Error('App root not found');
}

const app = new DiceApp(root);
await app.mount();
