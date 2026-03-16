/**
 * DVP Dashboard — vanilla JS, no framework.
 *
 * Renders:
 *   - Sidebar: ranked betting angles list (filterable by position / tier)
 *   - Main panel: detailed breakdown for the selected angle
 *     - Player stats + DVP rank callout
 *     - Full position DVP bar chart (all 30 teams ranked)
 *     - Last 10 game log table
 */

import './dvp.css';

// ─── State ────────────────────────────────────────────────────────────────────

const state = {
  status: 'idle',
  lastRefreshed: null,
  angles: [],
  rankings: {},
  selectedAngle: null,
  posFilter: 'ALL',
  tierFilter: 'ALL',
};

// ─── DOM refs ─────────────────────────────────────────────────────────────────

const $ = id => document.getElementById(id);

// ─── API helpers ─────────────────────────────────────────────────────────────

async function apiFetch(path) {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

// ─── Data loading ─────────────────────────────────────────────────────────────

async function pollStatus() {
  try {
    const data = await apiFetch('/api/dvp/status');
    state.status = data.status;
    state.lastRefreshed = data.lastRefreshed;
    renderStatusBadge();

    if (data.status === 'fetching') {
      setTimeout(pollStatus, 3000);
    } else if (data.status === 'ready') {
      await loadData();
    }
  } catch (e) {
    console.error('Status poll failed:', e);
    state.status = 'error';
    renderStatusBadge();
  }
}

async function loadData() {
  try {
    const [anglesData, rankingsData] = await Promise.all([
      apiFetch('/api/dvp/angles?limit=30'),
      apiFetch('/api/dvp/rankings'),
    ]);
    state.angles = anglesData.angles || [];
    state.rankings = rankingsData.rankings || {};
    renderSidebar();
    renderDetail();
  } catch (e) {
    console.error('Load failed:', e);
    renderError('Failed to load DVP data: ' + e.message);
  }
}

// ─── Renderers ────────────────────────────────────────────────────────────────

function renderStatusBadge() {
  const dot = document.querySelector('.status-dot');
  const text = document.querySelector('.status-text span');
  if (dot) {
    dot.className = `status-dot ${state.status}`;
  }
  if (text) {
    const ts = state.lastRefreshed
      ? `Updated ${new Date(state.lastRefreshed).toLocaleTimeString()}`
      : state.status === 'fetching' ? 'Loading data…' : state.status;
    text.textContent = ts;
  }
}

function renderSidebar() {
  const list = $('angle-list');
  if (!list) return;

  let filtered = state.angles;
  if (state.posFilter !== 'ALL') filtered = filtered.filter(a => a.position === state.posFilter);
  if (state.tierFilter !== 'ALL') filtered = filtered.filter(a => a.dvpTier === state.tierFilter);

  if (filtered.length === 0) {
    list.innerHTML = `<div class="no-games">No angles match current filters.</div>`;
    return;
  }

  list.innerHTML = filtered.map((angle, i) => `
    <div class="angle-card ${state.selectedAngle?.playerId === angle.playerId ? 'selected' : ''}"
         data-player-id="${angle.playerId}" role="button" tabindex="0">
      <div class="angle-rank">${i + 1}</div>
      <div class="angle-pos-badge ${angle.position}">${angle.position}</div>
      <div class="angle-info">
        <div class="angle-name">${escHtml(angle.playerName)}</div>
        <div class="angle-sub">
          ${angle.teamAbbr} vs <span style="color:var(--exploitable)">${angle.oppTeamAbbr}</span>
          · <span class="tier-badge ${angle.dvpTier}">${angle.dvpTier}</span>
        </div>
      </div>
      <div class="angle-score">
        <div class="angle-score-value">${angle.angleScore}</div>
        <div class="angle-score-label">Angle</div>
      </div>
    </div>
  `).join('');

  // Attach click handlers
  list.querySelectorAll('.angle-card').forEach(card => {
    card.addEventListener('click', () => {
      const id = parseInt(card.dataset.playerId);
      state.selectedAngle = state.angles.find(a => a.playerId === id) || null;
      renderSidebar();
      renderDetail();
    });
  });
}

function renderDetail() {
  const panel = $('detail-panel');
  if (!panel) return;

  const angle = state.selectedAngle;

  if (!angle) {
    panel.innerHTML = `
      <div class="detail-empty">
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
          <path d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"/>
        </svg>
        <p>Select a player from the left to see their DVP breakdown.</p>
      </div>`;
    return;
  }

  const posRankings = state.rankings[angle.position] || [];
  const maxAllowed = posRankings.length ? Math.max(...posRankings.map(r => r.avgFptsAllowed)) : 1;
  const posColor = { G: 'var(--g-color)', F: 'var(--f-color)', C: 'var(--c-color)' }[angle.position] || 'var(--accent)';

  // DVP bar chart — show all teams, highlight today's opponent
  const barRows = posRankings.map(entry => {
    const isOpp = entry.teamAbbr === angle.oppTeamAbbr;
    const pct = Math.max(4, (entry.avgFptsAllowed / maxAllowed) * 100).toFixed(1);
    const tierClass = entry.tier.toLowerCase();
    return `
      <div class="dvp-bar-row" style="${isOpp ? 'background:var(--accent-glow);border-radius:6px;padding:2px 4px;' : ''}">
        <div class="dvp-bar-label ${isOpp ? 'highlight' : ''}">${entry.teamAbbr}</div>
        <div class="dvp-bar-track">
          <div class="dvp-bar-fill ${tierClass} ${isOpp ? 'highlight' : ''}"
               style="width:${pct}%"></div>
        </div>
        <div class="dvp-bar-val">${entry.avgFptsAllowed}</div>
        ${isOpp ? `<span class="tier-badge ${entry.tier}" style="margin-left:6px">#${entry.rank}</span>` : ''}
      </div>`;
  }).join('');

  panel.innerHTML = `
    <div class="detail-panel">

      <!-- Hero card -->
      <div class="detail-hero">
        <div class="detail-hero-top">
          <div class="detail-pos-badge ${angle.position}"
               style="background:${posColor}22;color:${posColor}">${angle.position}</div>
          <div class="detail-hero-info">
            <h2>${escHtml(angle.playerName)}</h2>
            <div class="matchup-line">
              <span>${angle.teamAbbr}</span>
              <span>→</span>
              <span style="color:var(--exploitable);font-weight:700">${angle.oppTeamAbbr}</span>
              <span class="tier-badge ${angle.dvpTier}">${angle.dvpTier} DVP</span>
              <span class="conf-badge ${angle.confidence}">${angle.confidence} CONF</span>
            </div>
          </div>
        </div>

        <div class="stat-grid">
          <div class="stat-box">
            <div class="stat-val" style="color:var(--accent)">${angle.angleScore}</div>
            <div class="stat-label">Angle Score</div>
          </div>
          <div class="stat-box">
            <div class="stat-val">${angle.avgFpts}</div>
            <div class="stat-label">Avg FPTS</div>
          </div>
          <div class="stat-box">
            <div class="stat-val">${angle.avgPts}</div>
            <div class="stat-label">Avg PTS</div>
          </div>
          <div class="stat-box">
            <div class="stat-val">${angle.avgReb}</div>
            <div class="stat-label">Avg REB</div>
          </div>
          <div class="stat-box">
            <div class="stat-val">${angle.avgAst}</div>
            <div class="stat-label">Avg AST</div>
          </div>
          <div class="stat-box">
            <div class="stat-val" style="color:var(--exploitable)">#${angle.dvpRank}</div>
            <div class="stat-label">${angle.oppTeamAbbr} DVP Rank</div>
          </div>
          <div class="stat-box">
            <div class="stat-val">${angle.dvpAvgAllowed}</div>
            <div class="stat-label">Opp Allows (FPTS)</div>
          </div>
          <div class="stat-box">
            <div class="stat-val">${(angle.dvpMultiplier * 100).toFixed(0)}%</div>
            <div class="stat-label">DVP Multiplier</div>
          </div>
        </div>
      </div>

      <!-- DVP Bar Chart -->
      <div class="dvp-section">
        <h3>${angle.position} Position DVP — All Teams (${angle.oppTeamAbbr} highlighted)</h3>
        <div class="dvp-bar-list">${barRows}</div>
      </div>

      <!-- Recent games loader -->
      <div class="table-section" id="recent-games-section">
        <h3>Loading recent games…</h3>
      </div>

    </div>`;

  // Load recent games async
  loadRecentGames(angle.playerId, angle.playerName);
}

async function loadRecentGames(playerId, playerName) {
  const section = $('recent-games-section');
  if (!section) return;
  try {
    const data = await apiFetch(`/api/dvp/player/${playerId}`);
    const games = data.recentGames || [];
    if (!games.length) {
      section.innerHTML = `<h3>Recent Games</h3><div class="no-games">No recent game logs found.</div>`;
      return;
    }
    section.innerHTML = `
      <h3>Last ${games.length} Games — ${escHtml(playerName)}</h3>
      <table>
        <thead>
          <tr>
            <th>Date</th><th>Matchup</th>
            <th>PTS</th><th>REB</th><th>AST</th>
            <th>STL</th><th>BLK</th><th>TOV</th><th>MIN</th>
          </tr>
        </thead>
        <tbody>
          ${games.map(g => `
            <tr>
              <td>${g.date ? g.date.slice(0, 10) : '—'}</td>
              <td>${escHtml(g.matchup || '—')}</td>
              <td>${g.pts ?? '—'}</td>
              <td>${g.reb ?? '—'}</td>
              <td>${g.ast ?? '—'}</td>
              <td>${g.stl ?? '—'}</td>
              <td>${g.blk ?? '—'}</td>
              <td>${g.tov ?? '—'}</td>
              <td>${g.min ?? '—'}</td>
            </tr>`).join('')}
        </tbody>
      </table>`;
  } catch (e) {
    section.innerHTML = `<h3>Recent Games</h3>
      <div class="error-box">Could not load recent games: ${escHtml(e.message)}</div>`;
  }
}

function renderError(msg) {
  const panel = $('detail-panel');
  if (panel) panel.innerHTML = `<div class="error-box">${escHtml(msg)}</div>`;
}

// ─── Filter controls ──────────────────────────────────────────────────────────

function setupFilters() {
  document.querySelectorAll('.filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const type = btn.dataset.filterType;
      const value = btn.dataset.filterValue;
      if (type === 'pos') {
        state.posFilter = value;
        document.querySelectorAll('[data-filter-type="pos"]').forEach(b => b.classList.remove('active'));
      } else if (type === 'tier') {
        state.tierFilter = value;
        document.querySelectorAll('[data-filter-type="tier"]').forEach(b => b.classList.remove('active'));
      }
      btn.classList.add('active');
      renderSidebar();
    });
  });
}

// ─── Refresh button ───────────────────────────────────────────────────────────

function setupRefreshBtn() {
  const btn = $('refresh-btn');
  if (!btn) return;
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    btn.textContent = '↻ Refreshing…';
    try {
      await fetch('/api/dvp/refresh', { method: 'POST' });
      state.status = 'fetching';
      renderStatusBadge();
      setTimeout(pollStatus, 2000);
    } catch (e) {
      alert('Refresh failed: ' + e.message);
    } finally {
      btn.disabled = false;
      btn.textContent = '↻ Refresh';
    }
  });
}

// ─── Utility ──────────────────────────────────────────────────────────────────

function escHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ─── Init ─────────────────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', () => {
  setupFilters();
  setupRefreshBtn();
  pollStatus();
});
