function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[char]);
}

class UI {
  constructor() {
    this.els = {
      login: document.getElementById('login'),
      death: document.getElementById('death'),
      deathInfo: document.getElementById('deathInfo'),
      status: document.getElementById('status'),
      hud: document.getElementById('hud'),
      leaderboard: document.getElementById('leaderboard'),
      mass: document.getElementById('massValue'),
      rank: document.getElementById('rankValue'),
      players: document.getElementById('playersValue'),
      topList: document.getElementById('topList'),
      recordList: document.getElementById('recordList')
    };

    this.baseStatus = '';
    this.flashTimer = null;
  }

  showLogin(show) {
    this.els.login.classList.toggle('hidden', !show);
  }

  showGame(show) {
    this.els.hud.classList.toggle('hidden', !show);
    this.els.leaderboard.classList.toggle('hidden', !show);
  }

  showDeath(show, info) {
    if (info) this.els.deathInfo.textContent = info;
    this.els.death.classList.toggle('hidden', !show);
  }

  renderStatus(text) {
    this.els.status.textContent = text || '';
    this.els.status.classList.toggle('hidden', !text);
  }

  setBaseStatus(text) {
    this.baseStatus = text || '';
    if (!this.flashTimer) this.renderStatus(this.baseStatus);
  }

  flash(text) {
    this.renderStatus(text);
    clearTimeout(this.flashTimer);
    this.flashTimer = setTimeout(() => {
      this.flashTimer = null;
      this.renderStatus(this.baseStatus);
    }, 2200);
  }

  updateHud({ mass, rank, players }) {
    this.els.mass.textContent = String(mass);
    this.els.rank.textContent = rank ? `#${rank}` : '—';
    this.els.players.textContent = String(players);
  }

  updateLeaderboard(top) {
    this.els.topList.innerHTML = top.map((player, index) => {
      const color = /^#[0-9a-f]{6}$/i.test(player.color) ? player.color : '#4a4339';
      return `<li><span style="color:${color}">${escapeHtml(player.name)}</span> — ${player.mass}</li>`;
    }).join('') || '<li>Пока пусто</li>';
  }

  renderRecords(records) {
    this.els.recordList.innerHTML = records.map((record) => {
      return `<li><span>${escapeHtml(record.name)}</span> — ${record.bestMass}</li>`;
    }).join('') || '<li>Рекордов пока нет</li>';
  }
}
