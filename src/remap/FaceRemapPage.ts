import { FaceRemapRollPlayer } from './FaceRemapRollPlayer';

export class FaceRemapPage {
  private readonly player = new FaceRemapRollPlayer();

  constructor(private readonly root: HTMLDivElement) {}

  mount() {
    this.root.innerHTML = '';

    const shell = document.createElement('div');
    shell.className = 'lab-shell';

    const panel = document.createElement('div');
    panel.className = 'hud lab-panel';

    const title = document.createElement('div');
    title.className = 'hud-title';
    title.textContent = 'Face Remap Lab';

    const subtitle = document.createElement('div');
    subtitle.className = 'hud-subtitle';
    subtitle.textContent = 'Swap face labels only while the die spins too fast to read.';

    const note = document.createElement('div');
    note.className = 'hud-result';
    note.textContent = 'Base roll physics clip is fixed. During high spin, face mapping is switched so the final visible top shows the target.';

    const buttons = document.createElement('div');
    buttons.className = 'hud-controls';

    for (let face = 1; face <= 6; face += 1) {
      const button = document.createElement('button');
      button.className = face === 6 ? 'hud-button hud-button-primary' : 'hud-button';
      button.textContent = `Target ${face}`;
      button.addEventListener('click', () => {
        this.player.play(face);
        for (const child of buttons.children) {
          child.className = 'hud-button';
        }
        button.className = 'hud-button hud-button-primary';
      });
      buttons.append(button);
    }

    const links = document.createElement('div');
    links.className = 'hud-settings';
    const physicsLink = document.createElement('a');
    physicsLink.className = 'lab-link';
    physicsLink.href = '/';
    physicsLink.textContent = 'Back to physics page';
    const simLink = document.createElement('a');
    simLink.className = 'lab-link';
    simLink.href = '/simulation.html';
    simLink.textContent = 'Open precomputed playback page';
    links.append(physicsLink, simLink);

    panel.append(title, subtitle, note, buttons, links);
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
