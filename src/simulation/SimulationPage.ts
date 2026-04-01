import { PrecomputedRollPlayer } from './PrecomputedRollPlayer';

export class SimulationPage {
  private readonly player = new PrecomputedRollPlayer();

  constructor(private readonly root: HTMLDivElement) {}

  mount() {
    this.root.innerHTML = '';

    const shell = document.createElement('div');
    shell.className = 'lab-shell';

    const panel = document.createElement('div');
    panel.className = 'hud lab-panel';

    const title = document.createElement('div');
    title.className = 'hud-title';
    title.textContent = 'Simulation Lab';

    const subtitle = document.createElement('div');
    subtitle.className = 'hud-subtitle';
    subtitle.textContent = 'Precomputed D6 roll data playback';

    const description = document.createElement('div');
    description.className = 'hud-result';
    description.textContent = 'Pick a target face and replay a preloaded roll clip.';

    const buttons = document.createElement('div');
    buttons.className = 'hud-controls';

    for (let face = 1; face <= 6; face += 1) {
      const button = document.createElement('button');
      button.className = face === 1 ? 'hud-button hud-button-primary' : 'hud-button';
      button.textContent = `Face ${face}`;
      button.addEventListener('click', () => {
        this.player.play(face);
        for (const child of buttons.children) {
          child.className = 'hud-button';
        }
        button.className = 'hud-button hud-button-primary';
      });
      buttons.append(button);
    }

    const link = document.createElement('a');
    link.className = 'lab-link';
    link.href = '/';
    link.textContent = 'Back to physics page';

    panel.append(title, subtitle, description, buttons, link);
    shell.append(this.player.canvas, panel);
    this.root.append(shell);

    this.player.mount();
    window.addEventListener('resize', this.handleResize);
  }

  dispose() {
    window.removeEventListener('resize', this.handleResize);
    this.player.dispose();
  }

  private readonly handleResize = () => {
    this.player.resize(window.innerWidth, window.innerHeight);
  };
}
