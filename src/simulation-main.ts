import './styles.css';
import { SimulationPage } from './simulation/SimulationPage';

const root = document.querySelector<HTMLDivElement>('#app');

if (!root) {
  throw new Error('App root not found');
}

const page = new SimulationPage(root);
page.mount();
