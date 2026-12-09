import { FMScene } from './LilTanks.js';
import { MainMenu } from './LilTanks.js';

const config = {
  type: Phaser.AUTO,
    fps: {
    target: 60,
    forceSetTimeOut: true
  },
  width: 720,
  height: 360,
  backgroundColor: '#222222',
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH
  },
  
  physics: {
    default: 'arcade',
    arcade: {
        //debug: true
    }
	},
 
  render: {
    pixelArt: true,
    antialias: false,
    roundPixels: true
  },
  
  scene: [MainMenu, FMScene]
};

new Phaser.Game(config);