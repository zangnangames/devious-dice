import './styles.css';
import { FaceRemapPage } from './remap/FaceRemapPage';

const root = document.querySelector<HTMLDivElement>('#app');

if (!root) {
  throw new Error('App root not found');
}

const page = new FaceRemapPage(root);
page.mount();
