const renderer = new Renderer(document.getElementById('game'));
const ui = new UI();

let myId = null;
let myName = '';
let myTarget = null;
let latest = null;
let lastFrame = performance.now();
let lastInputSent = 0;

const visualPlayers = new Map();

const net = new Network({
  onOpen: () => {
    ui.setBaseStatus('Подключено');
    if (myName) net.join(myName);
  },
  onClose: () => {
    ui.setBaseStatus('Нет соединения. Переподключение…');
  },
  onMessage: (msg) => {
    switch (msg.type) {
      case 'welcome': {
        myId = msg.id;
        ui.renderRecords(msg.allTimeTop || []);
        ui.showLogin(false);
        ui.showGame(true);
        ui.setBaseStatus('');
        break;
      }
      case 'snapshot': {
        latest = msg;
        const me = msg.players.find((player) => player.id === myId);
        const rank = msg.top.findIndex((player) => player.id === myId) + 1;

        ui.updateHud({
          mass: me ? me.mass : 0,
          rank,
          players: msg.players.length
        });
        ui.updateLeaderboard(msg.top || []);
        break;
      }
      case 'died': {
        myTarget = null;
        ui.showDeath(true, `Ваша масса: ${Math.floor(msg.finalMass)}. Вас съел ${msg.by}.`);
        break;
      }
      case 'system': {
        ui.flash(msg.text);
        break;
      }
      default:
        break;
    }
  }
});

net.connect();

function joinGame() {
  const input = document.getElementById('nameInput');
  myName = input.value.trim().slice(0, 16) || 'Игрок';
  ui.setBaseStatus('Вход в игру…');
  net.join(myName);
}

document.getElementById('joinBtn').addEventListener('click', joinGame);
document.getElementById('nameInput').addEventListener('keydown', (event) => {
  if (event.key === 'Enter') joinGame();
});

document.getElementById('respawnBtn').addEventListener('click', () => {
  net.send({ type: 'respawn' });
  ui.showDeath(false);
});

function updateTarget(clientX, clientY) {
  if (!myId) return;
  myTarget = renderer.screenToWorld(clientX, clientY);
}

window.addEventListener('pointermove', (event) => {
  updateTarget(event.clientX, event.clientY);
});

window.addEventListener('touchmove', (event) => {
  if (event.touches.length > 0) {
    updateTarget(event.touches[0].clientX, event.touches[0].clientY);
  }
}, { passive: true });

function frame(now) {
  const dt = Math.min((now - lastFrame) / 1000, 0.05);
  lastFrame = now;

  let me = null;
  let targets = new Map();

  if (latest) {
    targets = new Map(latest.players.map((player) => [player.id, player]));
    const factor = 1 - Math.exp(-dt * window.GAME.INTERPOLATION);

    for (const [id, target] of targets) {
      let current = visualPlayers.get(id);
      if (!current) {
        current = { x: target.x, y: target.y, r: target.r };
        visualPlayers.set(id, current);
      }
      current.x += (target.x - current.x) * factor;
      current.y += (target.y - current.y) * factor;
      current.r += (target.r - current.r) * factor;
    }

    for (const id of [...visualPlayers.keys()]) {
      if (!targets.has(id)) visualPlayers.delete(id);
    }

    me = targets.has(myId) ? visualPlayers.get(myId) : null;

    if (myTarget && now - lastInputSent > window.GAME.INPUT_INTERVAL_MS) {
      net.send({ type: 'input', x: myTarget.x, y: myTarget.y });
      lastInputSent = now;
    }
  }

  renderer.updateCamera(me, dt);

  const players = [];
  for (const [id, current] of visualPlayers) {
    const raw = targets.get(id);
    if (!raw) continue;
    players.push({ ...raw, x: current.x, y: current.y, r: current.r });
  }

  renderer.draw({
    players,
    foods: latest ? latest.foods : [],
    myId
  });

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
