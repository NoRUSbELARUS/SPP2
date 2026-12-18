class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.camera = {
      x: window.GAME.WORLD.WIDTH / 2,
      y: window.GAME.WORLD.HEIGHT / 2,
      scale: 1
    };

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    this.canvas.width = window.innerWidth;
    this.canvas.height = window.innerHeight;
  }

  screenToWorld(screenX, screenY) {
    const camera = this.camera;
    return {
      x: (screenX - this.canvas.width / 2) / camera.scale + camera.x,
      y: (screenY - this.canvas.height / 2) / camera.scale + camera.y
    };
  }

  updateCamera(target, dt) {
    if (!target) return;

    const factor = 1 - Math.exp(-dt * 9);
    this.camera.x += (target.x - this.camera.x) * factor;
    this.camera.y += (target.y - this.camera.y) * factor;

    const desiredScale = Math.min(1.6, Math.max(0.35, 90 / (target.r + 45)));
    this.camera.scale += (desiredScale - this.camera.scale) * factor;
  }

  draw(view) {
    const ctx = this.ctx;
    const camera = this.camera;
    const width = this.canvas.width;
    const height = this.canvas.height;
    const world = window.GAME.WORLD;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#f4efe6';
    ctx.fillRect(0, 0, width, height);

    const offsetX = width / 2 - camera.x * camera.scale;
    const offsetY = height / 2 - camera.y * camera.scale;
    ctx.setTransform(camera.scale, 0, 0, camera.scale, offsetX, offsetY);

    const visibleLeft = camera.x - width / (2 * camera.scale);
    const visibleRight = camera.x + width / (2 * camera.scale);
    const visibleTop = camera.y - height / (2 * camera.scale);
    const visibleBottom = camera.y + height / (2 * camera.scale);

    ctx.strokeStyle = 'rgba(80, 65, 45, 0.09)';
    ctx.lineWidth = 1 / camera.scale;
    ctx.beginPath();
    for (let x = Math.floor(visibleLeft / 100) * 100; x <= visibleRight; x += 100) {
      ctx.moveTo(x, Math.max(0, visibleTop));
      ctx.lineTo(x, Math.min(world.HEIGHT, visibleBottom));
    }
    for (let y = Math.floor(visibleTop / 100) * 100; y <= visibleBottom; y += 100) {
      ctx.moveTo(Math.max(0, visibleLeft), y);
      ctx.lineTo(Math.min(world.WIDTH, visibleRight), y);
    }
    ctx.stroke();

    ctx.strokeStyle = 'rgba(140, 95, 55, 0.55)';
    ctx.lineWidth = 4 / camera.scale;
    ctx.strokeRect(0, 0, world.WIDTH, world.HEIGHT);

    for (const food of view.foods) {
      if (food.x < visibleLeft - 10 || food.x > visibleRight + 10 ||
          food.y < visibleTop - 10 || food.y > visibleBottom + 10) continue;

      ctx.fillStyle = food.color;
      ctx.beginPath();
      ctx.arc(food.x, food.y, food.r, 0, Math.PI * 2);
      ctx.fill();
    }

    const players = [...view.players].sort((a, b) => a.r - b.r);
    for (const player of players) {
      if (player.x + player.r < visibleLeft || player.x - player.r > visibleRight ||
          player.y + player.r < visibleTop || player.y - player.r > visibleBottom) continue;

      ctx.fillStyle = player.color;
      ctx.beginPath();
      ctx.arc(player.x, player.y, player.r, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(60, 45, 30, 0.45)';
      ctx.lineWidth = 2 / camera.scale;
      ctx.stroke();

      if (player.id === view.myId) {
        ctx.strokeStyle = '#2f2a24';
        ctx.lineWidth = 2 / camera.scale;
        ctx.setLineDash([8 / camera.scale, 6 / camera.scale]);
        ctx.beginPath();
        ctx.arc(player.x, player.y, player.r + 7 / camera.scale, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillStyle = '#2f2a24';
      ctx.shadowColor = '#ffffff';
      ctx.shadowBlur = 4 / camera.scale;
      ctx.font = `600 ${Math.round(15 / camera.scale)}px "Segoe UI", sans-serif`;
      ctx.fillText(player.name, player.x, player.y - player.r - 6 / camera.scale);

      ctx.fillStyle = '#6a6155';
      ctx.font = `${Math.round(12 / camera.scale)}px "Segoe UI", sans-serif`;
      ctx.fillText(`${player.mass}`, player.x, player.y - player.r - 22 / camera.scale);
      ctx.shadowBlur = 0;
    }

    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
}
