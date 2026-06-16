(function () {
  "use strict";

  const DATA = window.CPBL_DRAFT_DATA;
  const app = document.getElementById("app");

  const MODE_LABELS = {
    box: { title: "Box Score", zh: "數據公開", help: "看得到基本數據，但不顯示隱藏分數。" },
    scout: { title: "Scouting Report", zh: "球探報告", help: "看不到數字，只看隊內排名線索。" },
    gut: { title: "Gut Call", zh: "直覺選秀", help: "只看名字、年份球隊與可用位置。" },
  };

  const STARTER_HITTER_SLOTS = [
    { id: "C", label: "C", accepts: ["C"], group: "starter" },
    { id: "1B", label: "1B", accepts: ["1B"], group: "starter" },
    { id: "2B", label: "2B", accepts: ["2B"], group: "starter" },
    { id: "3B", label: "3B", accepts: ["3B"], group: "starter" },
    { id: "SS", label: "SS", accepts: ["SS"], group: "starter" },
    { id: "OF1", label: "OF", accepts: ["OF"], group: "starter" },
    { id: "OF2", label: "OF", accepts: ["OF"], group: "starter" },
    { id: "OF3", label: "OF", accepts: ["OF"], group: "starter" },
    { id: "DH", label: "DH", accepts: ["DH"], group: "starter" },
  ];

  const BENCH_HITTER_SLOTS = [
    { id: "BC", label: "Backup C", accepts: ["C"], group: "bench" },
    { id: "CIF", label: "Corner IF", accepts: ["1B", "3B"], group: "bench" },
    { id: "MIF", label: "Middle IF", accepts: ["2B", "SS"], group: "bench" },
    { id: "BOF", label: "Backup OF", accepts: ["OF"], group: "bench" },
  ];

  const HITTER_SLOTS = STARTER_HITTER_SLOTS.concat(BENCH_HITTER_SLOTS);
  const PITCHER_SLOTS = [
    { id: "SP1", label: "SP", accepts: ["SP"], group: "sp" },
    { id: "SP2", label: "SP", accepts: ["SP"], group: "sp" },
    { id: "SP3", label: "SP", accepts: ["SP"], group: "sp" },
    { id: "SP4", label: "SP", accepts: ["SP"], group: "sp" },
    { id: "SP5", label: "SP", accepts: ["SP"], group: "sp" },
    { id: "RP1", label: "RP", accepts: ["RP", "CL"], group: "rp" },
    { id: "RP2", label: "RP", accepts: ["RP", "CL"], group: "rp" },
    { id: "RP3", label: "RP", accepts: ["RP", "CL"], group: "rp" },
    { id: "RP4", label: "RP", accepts: ["RP", "CL"], group: "rp" },
    { id: "RP5", label: "RP", accepts: ["RP", "CL"], group: "rp" },
    { id: "RP6", label: "RP", accepts: ["RP", "CL"], group: "rp" },
    { id: "CL1", label: "CL", accepts: ["CL"], group: "cl" },
    { id: "CL2", label: "CL", accepts: ["CL"], group: "cl" },
  ];

  const HITTER_WEIGHTS = {
    C: 4.6667,
    "1B": 4.6667,
    "2B": 4.6667,
    "3B": 4.6667,
    SS: 4.6667,
    OF1: 4.6667,
    OF2: 4.6667,
    OF3: 4.6667,
    DH: 4.6667,
    BC: 2,
    CIF: 2,
    MIF: 2,
    BOF: 2,
  };

  const PITCHER_WEIGHTS = {
    SP1: 5,
    SP2: 5,
    SP3: 5,
    SP4: 5,
    SP5: 5,
    RP1: 2.8333,
    RP2: 2.8333,
    RP3: 2.8333,
    RP4: 2.8333,
    RP5: 2.8333,
    RP6: 2.8333,
    CL1: 4,
    CL2: 4,
  };

  const SORT_OPTIONS = {
    hitters: [
      { key: "ops", label: "OPS", highGood: true },
      { key: "avg", label: "AVG", highGood: true },
      { key: "hr", label: "HR", highGood: true },
      { key: "pa", label: "PA", highGood: true },
    ],
    pitchers: [
      { key: "era", label: "ERA", highGood: false },
      { key: "whip", label: "WHIP", highGood: false },
      { key: "k", label: "K", highGood: true },
      { key: "ipOuts", label: "IP", highGood: true },
    ],
  };

  const state = {
    screen: "home",
    mode: "box",
    playerName: "",
    seed: "",
    rounds: [],
    challengePlayers: [],
    roundIndex: 0,
    activeTab: "hitters",
    scoutSort: { hitters: "ops", pitchers: "era" },
    rosterOpen: false,
    roster: {},
    roundDraft: [],
    lockedDraft: [],
    revealed: false,
    error: "",
  };

  function createRng(seedText) {
    let h = 2166136261;
    for (let i = 0; i < seedText.length; i += 1) {
      h ^= seedText.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return function rng() {
      h += h << 13;
      h ^= h >>> 7;
      h += h << 3;
      h ^= h >>> 17;
      h += h << 5;
      return ((h >>> 0) % 1000000) / 1000000;
    };
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function formatNumber(value, digits) {
    if (value === null || value === undefined || Number.isNaN(Number(value))) return "-";
    return Number(value).toFixed(digits);
  }

  function exposureLabel(reliability) {
    if (reliability >= 0.85) return "充足";
    if (reliability >= 0.55) return "中等";
    return "偏小";
  }

  function gradeFor(score) {
    if (score >= 85) return "S";
    if (score >= 75) return "A";
    if (score >= 65) return "B";
    if (score >= 55) return "C";
    return "D";
  }

  function seedNow() {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  }

  function pickRounds(seed, count) {
    const rng = createRng(seed);
    const teams = DATA.teams.slice();
    for (let i = teams.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      [teams[i], teams[j]] = [teams[j], teams[i]];
    }
    return teams.slice(0, count).map((team) => team.id);
  }

  function getTeam(teamId) {
    return DATA.teamsById[teamId] || DATA.teams.find((team) => team.id === teamId);
  }

  function currentTeam() {
    return getTeam(state.rounds[state.roundIndex]);
  }

  function resetDraftState() {
    state.roundIndex = 0;
    state.activeTab = "hitters";
    state.rosterOpen = false;
    state.roster = {};
    state.roundDraft = [];
    state.lockedDraft = [];
    state.revealed = false;
    HITTER_SLOTS.concat(PITCHER_SLOTS).forEach((slot) => {
      state.roster[slot.id] = null;
    });
  }

  function countSide(side, includeRound) {
    let count = state.lockedDraft.filter((pick) => pick.side === side).length;
    if (includeRound) count += state.roundDraft.filter((pick) => pick.side === side).length;
    return count;
  }

  function roundLimits(side) {
    const total = 13;
    const already = countSide(side, false);
    const remainingSlots = total - already;
    const remainingRounds = 8 - state.roundIndex;
    const min = Math.max(1, remainingSlots - 2 * (remainingRounds - 1));
    const max = Math.min(2, remainingSlots - 1 * (remainingRounds - 1));
    return { min, max };
  }

  function openSlotsForPlayer(player, side) {
    const slots = side === "hitters" ? HITTER_SLOTS : PITCHER_SLOTS;
    const keys = side === "hitters" ? player.positions : player.roles;
    return slots.filter((slot) => {
      if (state.roster[slot.id]) return false;
      return slot.accepts.some((key) => keys.includes(key));
    });
  }

  function slotChoiceKey(slot) {
    return slot.label;
  }

  function slotChoicesForPlayer(player, side, currentSlot) {
    const currentKey = currentSlot ? slotChoiceKey(currentSlot) : "";
    const seen = new Set();
    return openSlotsForPlayer(player, side)
      .filter((slot) => slotChoiceKey(slot) !== currentKey)
      .filter((slot) => {
        const key = slotChoiceKey(slot);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
  }

  function displayEligibility(player, side) {
    if (side === "hitters") {
      const positions = Array.from(new Set((player.positions || []).filter((position) => position !== "DH")));
      return positions.length ? positions.join(" / ") : "DH";
    }
    return Array.from(new Set(player.roles || [])).join(" / ");
  }

  function sortKeyFor(side) {
    const options = SORT_OPTIONS[side] || [];
    return state.scoutSort?.[side] || options[0]?.key || "";
  }

  function sortConfigFor(side) {
    const options = SORT_OPTIONS[side] || [];
    return options.find((option) => option.key === sortKeyFor(side)) || options[0];
  }

  function sortCandidates(players, side) {
    const config = sortConfigFor(side);
    if (state.mode !== "scout" || !config) return players;
    return players.slice().sort((a, b) => {
      const aValue = Number(a.stats[config.key]);
      const bValue = Number(b.stats[config.key]);
      const aMissing = !Number.isFinite(aValue);
      const bMissing = !Number.isFinite(bValue);
      if (aMissing && bMissing) return a.name.localeCompare(b.name, "zh-Hant");
      if (aMissing) return 1;
      if (bMissing) return -1;
      const diff = config.highGood ? bValue - aValue : aValue - bValue;
      return diff || a.name.localeCompare(b.name, "zh-Hant");
    });
  }

  function renderScoutSort(side) {
    if (state.mode !== "scout") return "";
    const selected = sortKeyFor(side);
    const chips = (SORT_OPTIONS[side] || []).map((option) => `
      <button class="sort-chip ${selected === option.key ? "active" : ""}" data-action="sort-candidates" data-sort="${option.key}">
        ${option.label}
      </button>
    `).join("");
    return `
      <div class="sort-bar">
        <span class="sort-label">隊內排序</span>
        <div class="sort-options">${chips}</div>
        <span class="sort-note">卡片仍保留四項排名線索</span>
      </div>
    `;
  }

  function isPlayerPicked(playerId) {
    return state.roundDraft.concat(state.lockedDraft).some((pick) => pick.playerId === playerId);
  }

  function playerById(playerId) {
    for (const team of DATA.teams) {
      const hitter = team.hitters.find((candidate) => candidate.id === playerId);
      if (hitter) return { player: hitter, side: "hitters", team };
      const pitcher = team.pitchers.find((candidate) => candidate.id === playerId);
      if (pitcher) return { player: pitcher, side: "pitchers", team };
    }
    return null;
  }

  function addPick(playerId, side, slotId) {
    const team = currentTeam();
    const player = side === "hitters"
      ? team.hitters.find((candidate) => candidate.id === playerId)
      : team.pitchers.find((candidate) => candidate.id === playerId);
    if (!player || state.roster[slotId] || isPlayerPicked(playerId)) return;
    const limit = roundLimits(side);
    const sideRoundCount = state.roundDraft.filter((pick) => pick.side === side).length;
    if (sideRoundCount >= limit.max) return;
    state.roster[slotId] = playerId;
    state.roundDraft.push({
      round: state.roundIndex + 1,
      teamId: team.id,
      side,
      slotId,
      playerId,
    });
    state.rosterOpen = true;
    render();
  }

  function removeRoundPick(slotId) {
    const index = state.roundDraft.findIndex((pick) => pick.slotId === slotId);
    if (index < 0) return;
    state.roster[slotId] = null;
    state.roundDraft.splice(index, 1);
    render();
  }

  function moveRosterSlot(fromSlotId, toSlotId) {
    const playerId = state.roster[fromSlotId];
    if (!playerId || state.roster[toSlotId]) return;
    const resolved = playerById(playerId);
    if (!resolved) return;
    const slots = resolved.side === "hitters" ? HITTER_SLOTS : PITCHER_SLOTS;
    const targetSlot = slots.find((slot) => slot.id === toSlotId);
    const keys = resolved.side === "hitters" ? resolved.player.positions : resolved.player.roles;
    if (!targetSlot || !targetSlot.accepts.some((key) => keys.includes(key))) return;
    state.roster[toSlotId] = playerId;
    state.roster[fromSlotId] = null;
    state.roundDraft.concat(state.lockedDraft).forEach((pick) => {
      if (pick.playerId === playerId && pick.slotId === fromSlotId) {
        pick.slotId = toSlotId;
      }
    });
    render();
  }

  function canCompleteRound() {
    const hitterLimit = roundLimits("hitters");
    const pitcherLimit = roundLimits("pitchers");
    const hitterCount = state.roundDraft.filter((pick) => pick.side === "hitters").length;
    const pitcherCount = state.roundDraft.filter((pick) => pick.side === "pitchers").length;
    return hitterCount >= hitterLimit.min
      && hitterCount <= hitterLimit.max
      && pitcherCount >= pitcherLimit.min
      && pitcherCount <= pitcherLimit.max;
  }

  function completeRound() {
    if (!canCompleteRound()) return;
    state.lockedDraft = state.lockedDraft.concat(state.roundDraft);
    state.roundDraft = [];
    if (state.roundIndex >= 7) {
      finishDraft();
    } else {
      state.roundIndex += 1;
      state.activeTab = "hitters";
      render();
    }
  }

  function percentileRanks(players, side) {
    const stats = side === "hitters"
      ? [
          ["ops", true],
          ["avg", true],
          ["hr", true],
          ["pa", true],
        ]
      : [
          ["era", false],
          ["whip", false],
          ["k", true],
          ["ipOuts", true],
        ];
    const ranks = {};
    stats.forEach(([key, highGood]) => {
      const sorted = players
        .slice()
        .sort((a, b) => highGood ? Number(b.stats[key]) - Number(a.stats[key]) : Number(a.stats[key]) - Number(b.stats[key]));
      sorted.forEach((player, index) => {
        if (!ranks[player.id]) ranks[player.id] = {};
        ranks[player.id][key] = index + 1;
      });
    });
    return ranks;
  }

  function statCells(player, side, ranks) {
    if (state.mode === "gut") {
      return "";
    }
    if (state.mode === "scout") {
      if (side === "hitters") {
        return `
          <div class="rank-grid">
            <span>OPS #${ranks[player.id]?.ops ?? "-"}</span>
            <span>AVG #${ranks[player.id]?.avg ?? "-"}</span>
            <span>HR #${ranks[player.id]?.hr ?? "-"}</span>
            <span>PA #${ranks[player.id]?.pa ?? "-"}</span>
          </div>
        `;
      }
      return `
        <div class="rank-grid">
          <span>ERA #${ranks[player.id]?.era ?? "-"}</span>
          <span>WHIP #${ranks[player.id]?.whip ?? "-"}</span>
          <span>K #${ranks[player.id]?.k ?? "-"}</span>
          <span>IP #${ranks[player.id]?.ipOuts ?? "-"}</span>
        </div>
      `;
    }
    if (side === "hitters") {
      return `
        <div class="stat-grid">
          <span>PA <b>${player.stats.pa}</b></span>
          <span>AVG <b>${formatNumber(player.stats.avg, 3)}</b></span>
          <span>OBP <b>${formatNumber(player.stats.obp, 3)}</b></span>
          <span>SLG <b>${formatNumber(player.stats.slg, 3)}</b></span>
          <span>OPS <b>${formatNumber(player.stats.ops, 3)}</b></span>
          <span>HR <b>${player.stats.hr}</b></span>
          <span>SB <b>${player.stats.sb}</b></span>
          <span>出賽量 <b>${exposureLabel(player.reliability)}</b></span>
        </div>
      `;
    }
    return `
      <div class="stat-grid">
        <span>G <b>${player.stats.g}</b></span>
        <span>GS <b>${player.stats.gs}</b></span>
        <span>IP <b>${player.stats.ip}</b></span>
        <span>ERA <b>${formatNumber(player.stats.era, 2)}</b></span>
        <span>WHIP <b>${formatNumber(player.stats.whip, 2)}</b></span>
        <span>K <b>${player.stats.k}</b></span>
        <span>SV <b>${player.stats.sv}</b></span>
        <span>HLD <b>${player.stats.hld}</b></span>
        <span>出賽量 <b>${exposureLabel(player.reliability)}</b></span>
      </div>
    `;
  }

  function renderCandidate(player, side, ranks) {
    const openSlots = slotChoicesForPlayer(player, side);
    const picked = isPlayerPicked(player.id);
    const tagLabel = displayEligibility(player, side);
    const slotButtons = openSlots.map((slot) => {
      return `<button class="mini-button" data-action="pick" data-player="${escapeHtml(player.id)}" data-side="${side}" data-slot="${slot.id}">${slot.label}</button>`;
    }).join("");
    return `
      <article class="player-card ${picked ? "is-picked" : ""}">
        <div class="player-main">
          <div>
            <div class="player-name">${escapeHtml(player.name)}</div>
            <div class="player-meta">${escapeHtml(tagLabel)}</div>
          </div>
          <div class="sample-chip">${state.mode === "gut" ? "名單" : `出賽量 ${exposureLabel(player.reliability)}`}</div>
        </div>
        ${statCells(player, side, ranks)}
        <div class="slot-actions">${picked ? "<span class=\"locked-note\">已選</span>" : slotButtons || "<span class=\"locked-note\">無可用欄位</span>"}</div>
      </article>
    `;
  }

  function renderRosterSlot(slot, side) {
    const playerId = state.roster[slot.id];
    const roundPick = state.roundDraft.find((pick) => pick.slotId === slot.id);
    const resolved = playerId ? playerById(playerId) : null;
    const player = resolved?.player;
    const moveTargets = player ? slotChoicesForPlayer(player, resolved.side, slot)
      .map((target) => `<button class="slot-move" data-action="move-slot" data-from="${slot.id}" data-to="${target.id}">移到 ${target.label}</button>`)
      .join("") : "";
    return `
      <div class="roster-slot ${player ? "filled" : ""}">
        <div class="slot-label">${slot.label}</div>
        <div class="slot-name">${player ? escapeHtml(player.name) : "空位"}</div>
        ${player ? `<div class="slot-sub">${escapeHtml(resolved.team.year)} ${escapeHtml(resolved.team.teamName)}</div>` : ""}
        ${moveTargets ? `<div class="slot-moves">${moveTargets}</div>` : ""}
        ${roundPick ? `<button class="slot-remove" data-action="remove-pick" data-slot="${slot.id}">移除</button>` : ""}
      </div>
    `;
  }

  function renderRosterPanel() {
    const rosterCount = countSide("hitters", true) + countSide("pitchers", true);
    return `
      <aside class="roster-panel ${state.rosterOpen ? "is-open" : "is-collapsed"}">
        <div class="panel-heading">
          <div>
            <span class="eyebrow">Roster</span>
            <h2>我的陣容 ${rosterCount} / 26</h2>
          </div>
          <div class="count-badge">${countSide("hitters", true)}/13 打 · ${countSide("pitchers", true)}/13 投</div>
          <button class="drawer-toggle" data-action="toggle-roster">${state.rosterOpen ? "收合" : "展開"} ${state.rosterOpen ? "▼" : "▲"}</button>
        </div>
        <div class="roster-section-title">先發打線</div>
        <div class="roster-grid compact">${STARTER_HITTER_SLOTS.map((slot) => renderRosterSlot(slot, "hitters")).join("")}</div>
        <div class="roster-section-title">板凳</div>
        <div class="roster-grid compact">${BENCH_HITTER_SLOTS.map((slot) => renderRosterSlot(slot, "hitters")).join("")}</div>
        <div class="roster-section-title">投手</div>
        <div class="roster-grid compact">${PITCHER_SLOTS.map((slot) => renderRosterSlot(slot, "pitchers")).join("")}</div>
      </aside>
    `;
  }

  function renderDraft() {
    const team = currentTeam();
    if (!team) {
      state.error = "找不到這一輪的球隊資料。";
      return renderHome();
    }
    const hitterLimit = roundLimits("hitters");
    const pitcherLimit = roundLimits("pitchers");
    const hitterRoundCount = state.roundDraft.filter((pick) => pick.side === "hitters").length;
    const pitcherRoundCount = state.roundDraft.filter((pick) => pick.side === "pitchers").length;
    const rawCandidates = state.activeTab === "hitters" ? team.hitters : team.pitchers;
    const candidates = sortCandidates(rawCandidates, state.activeTab);
    const ranks = percentileRanks(rawCandidates, state.activeTab);
    return `
      <main class="draft-layout">
        <section class="draft-main">
          <div class="topbar">
            <button class="ghost-button" data-action="home">新挑戰</button>
            <div class="mode-pill">${MODE_LABELS[state.mode].title}｜${MODE_LABELS[state.mode].zh}</div>
          </div>
          <div class="round-hero">
            <div>
              <span class="eyebrow">Round ${state.roundIndex + 1} / 8</span>
              <h1>${escapeHtml(team.year)} ${escapeHtml(team.teamName)}</h1>
              <p>${escapeHtml(team.leagueLabel || "一軍例行賽")} · ${escapeHtml(DATA.dataVersion)}</p>
            </div>
            <div class="round-rules">
              <div>打者 ${hitterRoundCount}/${hitterLimit.min === hitterLimit.max ? hitterLimit.min : `${hitterLimit.min}-${hitterLimit.max}`}</div>
              <div>投手 ${pitcherRoundCount}/${pitcherLimit.min === pitcherLimit.max ? pitcherLimit.min : `${pitcherLimit.min}-${pitcherLimit.max}`}</div>
            </div>
          </div>
          <div class="tabs">
            <button class="${state.activeTab === "hitters" ? "active" : ""}" data-action="tab" data-tab="hitters">打者</button>
            <button class="${state.activeTab === "pitchers" ? "active" : ""}" data-action="tab" data-tab="pitchers">投手</button>
          </div>
          ${renderScoutSort(state.activeTab)}
          <div class="candidate-grid">
            ${candidates.map((player) => renderCandidate(player, state.activeTab, ranks)).join("")}
          </div>
          <div class="round-footer">
            <div class="hint-line">${canCompleteRound() ? "本輪可以送出。" : "請補足本輪最低選秀人數。"}</div>
            <button class="primary-button" data-action="complete-round" ${canCompleteRound() ? "" : "disabled"}>${state.roundIndex === 7 ? "完成選秀" : "進入下一輪"}</button>
          </div>
        </section>
        ${renderRosterPanel()}
      </main>
    `;
  }

  function slotScore(slotId) {
    const playerId = state.roster[slotId];
    if (!playerId) return 0;
    const resolved = playerById(playerId);
    return resolved?.player?.score ?? 0;
  }

  function calculateResult(name, roster, picks) {
    let teamScore = 0;
    Object.keys(HITTER_WEIGHTS).forEach((slotId) => {
      const playerId = roster[slotId];
      if (!playerId) return;
      const resolved = playerById(playerId);
      teamScore += (HITTER_WEIGHTS[slotId] * (resolved?.player?.score ?? 0)) / 100;
    });
    Object.keys(PITCHER_WEIGHTS).forEach((slotId) => {
      const playerId = roster[slotId];
      if (!playerId) return;
      const resolved = playerById(playerId);
      teamScore += (PITCHER_WEIGHTS[slotId] * (resolved?.player?.score ?? 0)) / 100;
    });
    const wins = Math.max(0, Math.min(120, Math.round(60 + (teamScore - 50) * 1.2)));
    const losses = 120 - wins;
    const offense = averageSlots(HITTER_SLOTS.map((slot) => roster[slot.id]));
    const rotation = averageSlots(PITCHER_SLOTS.filter((slot) => slot.group === "sp").map((slot) => roster[slot.id]));
    const bullpen = averageSlots(PITCHER_SLOTS.filter((slot) => slot.group !== "sp").map((slot) => roster[slot.id]));
    const bench = averageSlots(BENCH_HITTER_SLOTS.map((slot) => roster[slot.id]));
    return {
      n: name,
      score: Number(teamScore.toFixed(2)),
      w: wins,
      l: losses,
      ratings: {
        offense: Number(offense.toFixed(1)),
        rotation: Number(rotation.toFixed(1)),
        bullpen: Number(bullpen.toFixed(1)),
        bench: Number(bench.toFixed(1)),
      },
      roster: compactRoster(roster),
      picks: picks.map((pick) => [pick.round, pick.teamId, pick.side === "hitters" ? "H" : "P", pick.slotId, pick.playerId]),
    };
  }

  function averageSlots(playerIds) {
    const scores = playerIds
      .map((playerId) => playerId ? playerById(playerId)?.player?.score : null)
      .filter((score) => typeof score === "number");
    if (!scores.length) return 0;
    return scores.reduce((sum, score) => sum + score, 0) / scores.length;
  }

  function compactRoster(roster) {
    const out = {};
    Object.keys(roster).forEach((slotId) => {
      if (roster[slotId]) out[slotId] = roster[slotId];
    });
    return out;
  }

  function expandRoster(resultRoster) {
    const roster = {};
    HITTER_SLOTS.concat(PITCHER_SLOTS).forEach((slot) => {
      roster[slot.id] = resultRoster?.[slot.id] || null;
    });
    return roster;
  }

  function finishDraft() {
    const result = calculateResult(state.playerName || "匿名球探", state.roster, state.lockedDraft.concat(state.roundDraft));
    state.challengePlayers.push(result);
    state.lockedDraft = state.lockedDraft.concat(state.roundDraft);
    state.roundDraft = [];
    state.revealed = true;
    state.screen = "results";
    render();
  }

  function challengePayload(playersOverride) {
    return {
      v: 1,
      dv: DATA.dataVersion,
      mode: state.mode,
      seed: state.seed,
      rounds: state.rounds,
      players: playersOverride || state.challengePlayers,
    };
  }

  function encodePayload(payload) {
    const json = JSON.stringify(payload);
    const bytes = new TextEncoder().encode(json);
    let binary = "";
    bytes.forEach((byte) => {
      binary += String.fromCharCode(byte);
    });
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  }

  function decodePayload(encoded) {
    const padded = encoded.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((encoded.length + 3) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return JSON.parse(new TextDecoder().decode(bytes));
  }

  function shareUrl() {
    const payload = challengePayload();
    return `${location.href.split("#")[0]}#challenge=${encodePayload(payload)}`;
  }

  function copyShare() {
    const url = shareUrl();
    if (navigator.clipboard) {
      navigator.clipboard.writeText(url).catch(() => {});
    }
    const input = document.getElementById("share-link");
    if (input) {
      input.value = url;
      input.select();
    }
  }

  function openShareForTesting() {
    const url = shareUrl();
    location.href = url;
    window.setTimeout(() => {
      if (loadChallengeFromHash()) render();
    }, 0);
  }

  function startNewGame() {
    const nameInput = document.getElementById("player-name");
    const modeInput = document.querySelector("input[name='mode']:checked");
    state.playerName = (nameInput?.value || "").trim() || "匿名球探";
    state.mode = modeInput?.value || "box";
    state.seed = seedNow();
    state.rounds = pickRounds(state.seed, 8);
    state.challengePlayers = [];
    resetDraftState();
    state.screen = "draft";
    history.replaceState(null, "", location.pathname);
    render();
  }

  function joinChallenge() {
    const nameInput = document.getElementById("player-name");
    state.playerName = (nameInput?.value || "").trim() || "匿名球探";
    resetDraftState();
    state.screen = "draft";
    render();
  }

  function loadChallengeFromHash() {
    const match = location.hash.match(/challenge=([^&]+)/);
    if (!match) return false;
    try {
      const payload = decodePayload(match[1]);
      state.mode = payload.mode || "box";
      state.seed = payload.seed || "";
      state.rounds = payload.rounds || pickRounds(state.seed || seedNow(), 8);
      state.challengePlayers = payload.players || [];
      state.screen = state.challengePlayers.length >= 4 ? "results" : "join";
      resetDraftState();
      return true;
    } catch (error) {
      state.error = "分享連結讀取失敗。";
      return false;
    }
  }

  function renderHome() {
    return `
      <main class="home-screen">
        <section class="home-card">
          <div class="brand-row">
            <div class="brand-mark">CPBL</div>
            <div>
              <span class="eyebrow">Draft Challenge</span>
              <h1>中職選秀挑戰</h1>
            </div>
          </div>
          ${state.error ? `<div class="error-box">${escapeHtml(state.error)}</div>` : ""}
          <div class="challenge-meta">
            <div>資料版本：${escapeHtml(DATA.dataVersion)}</div>
            <div>${escapeHtml(DATA.sourceNote || "")}</div>
          </div>
          <section class="rules-box">
            <h2>規則簡介</h2>
            <div class="rules-grid">
              <div>
                <b>26 人名單</b>
                <span>13 打者、13 投手。打者含 9 個先發位置與 4 個板凳分類；投手含 5 SP、6 RP、2 CL。</span>
              </div>
              <div>
                <b>8 輪選秀</b>
                <span>每輪隨機抽一個年份球隊。每輪打者選 1-2 人、投手選 1-2 人，系統會動態限制避免最後補不完。</span>
              </div>
              <div>
                <b>出賽量</b>
                <span>出賽量充足的成績可信度較高；出賽量偏小的爆發表現會在背後評分中往平均修正。</span>
              </div>
              <div>
                <b>朋友題庫</b>
                <span>完成後可分享同一份 8 輪題庫。朋友完成前看不到你的結果，完成後一起比較戰績與名單。</span>
              </div>
            </div>
          </section>
          <label class="field-label" for="player-name">你的名字</label>
          <input id="player-name" class="text-input" maxlength="16" placeholder="輸入暱稱" />
          <div class="mode-grid">
            ${Object.entries(MODE_LABELS).map(([key, mode], index) => `
              <label class="mode-card">
                <input type="radio" name="mode" value="${key}" ${index === 0 ? "checked" : ""} />
                <span class="mode-title">${mode.title}</span>
                <span class="mode-zh">${mode.zh}</span>
                <span class="mode-help">${mode.help}</span>
              </label>
            `).join("")}
          </div>
          <button class="primary-button full" data-action="start-new">開新挑戰</button>
        </section>
      </main>
    `;
  }

  function renderJoin() {
    const mode = MODE_LABELS[state.mode] || MODE_LABELS.box;
    return `
      <main class="home-screen">
        <section class="home-card">
          <div class="brand-row">
            <div class="brand-mark">VS</div>
            <div>
              <span class="eyebrow">Challenge Link</span>
              <h1>朋友題庫</h1>
            </div>
          </div>
          <div class="challenge-meta">
            <div>${mode.title}｜${mode.zh}</div>
            <div>${state.rounds.length} 輪 · 已完成 ${state.challengePlayers.length}/4 人</div>
          </div>
          <label class="field-label" for="player-name">你的名字</label>
          <input id="player-name" class="text-input" maxlength="16" placeholder="輸入暱稱" />
          <button class="primary-button full" data-action="join-challenge">開始同一份題庫</button>
        </section>
      </main>
    `;
  }

  function renderResultRoster(playerResult) {
    const roster = expandRoster(playerResult.roster);
    const renderRows = (slots) => slots.map((slot) => {
      const playerId = roster[slot.id];
      const resolved = playerId ? playerById(playerId) : null;
      return `
        <div class="result-slot">
          <span>${slot.label}</span>
          <b>${resolved ? escapeHtml(resolved.player.name) : "-"}</b>
          <em>${resolved ? `${escapeHtml(resolved.team.year)} ${escapeHtml(resolved.team.teamName)}` : ""}</em>
        </div>
      `;
    }).join("");
    return `
      <div class="result-roster-block">
        <div class="roster-section-title">先發打線</div>
        <div class="result-roster">${renderRows(STARTER_HITTER_SLOTS)}</div>
        <div class="roster-section-title">板凳</div>
        <div class="result-roster">${renderRows(BENCH_HITTER_SLOTS)}</div>
        <div class="roster-section-title">投手</div>
        <div class="result-roster">${renderRows(PITCHER_SLOTS)}</div>
      </div>
    `;
  }

  function renderPickLog(playerResult) {
    const rows = (playerResult.picks || []).map((pick) => {
      const [round, teamId, sideCode, slotId, playerId] = pick;
      const team = getTeam(teamId);
      const resolved = playerById(playerId);
      return `
        <div class="pick-row">
          <span>R${round}</span>
          <span>${team ? `${team.year} ${team.teamName}` : teamId}</span>
          <span>${sideCode === "H" ? "打者" : "投手"}</span>
          <span>${slotId}</span>
          <b>${resolved ? escapeHtml(resolved.player.name) : playerId}</b>
        </div>
      `;
    }).join("");
    return `<div class="pick-log">${rows}</div>`;
  }

  function sortedResults() {
    return state.challengePlayers.slice().sort((a, b) => b.w - a.w || b.score - a.score);
  }

  function resultSlotLabel(slot) {
    const labels = {
      C: "捕手",
      "1B": "一壘",
      "2B": "二壘",
      "3B": "三壘",
      SS: "游擊",
      OF1: "外野",
      OF2: "外野",
      OF3: "外野",
      DH: "指定打擊",
      BC: "替補捕",
      CIF: "角落內野",
      MIF: "中線內野",
      BOF: "替補外野",
      SP1: "先發",
      SP2: "先發",
      SP3: "先發",
      SP4: "先發",
      SP5: "先發",
      RP1: "中繼",
      RP2: "中繼",
      RP3: "中繼",
      RP4: "中繼",
      RP5: "中繼",
      RP6: "中繼",
      CL1: "終結者",
      CL2: "終結者",
    };
    return labels[slot.id] || slot.label;
  }

  function resultStatText(resolved, side) {
    if (!resolved) return "";
    const stats = resolved.player.stats;
    if (side === "hitters") {
      return `${formatNumber(stats.avg, 3).replace(/^0/, "")} AVG · ${stats.hr} HR · ${stats.pa} PA`;
    }
    return `${formatNumber(stats.era, 2)} ERA · ${stats.g} G · ${stats.k} K`;
  }

  function teamPillColor(teamName) {
    const colors = ["#d9a400", "#0d5fb3", "#2a8a35", "#31a5d6", "#b62e3a", "#7b5bc7"];
    let hash = 0;
    for (let i = 0; i < String(teamName).length; i += 1) {
      hash = (hash * 31 + String(teamName).charCodeAt(i)) >>> 0;
    }
    return colors[hash % colors.length];
  }

  function drawRoundedRect(ctx, x, y, width, height, radius) {
    const r = Math.min(radius, width / 2, height / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + width, y, x + width, y + height, r);
    ctx.arcTo(x + width, y + height, x, y + height, r);
    ctx.arcTo(x, y + height, x, y, r);
    ctx.arcTo(x, y, x + width, y, r);
    ctx.closePath();
  }

  function fitText(ctx, text, maxWidth) {
    const value = String(text || "");
    if (ctx.measureText(value).width <= maxWidth) return value;
    let out = value;
    while (out.length > 1 && ctx.measureText(`${out}...`).width > maxWidth) {
      out = out.slice(0, -1);
    }
    return `${out}...`;
  }

  function drawLineupRow(ctx, y, slot, resolved, side) {
    const player = resolved?.player;
    const team = resolved?.team;
    ctx.fillStyle = "#9aa8c2";
    ctx.font = "700 30px Arial, Microsoft JhengHei, sans-serif";
    ctx.fillText(resultSlotLabel(slot), 92, y + 38);
    ctx.fillStyle = "#f8fbff";
    ctx.font = "900 34px Arial, Microsoft JhengHei, sans-serif";
    ctx.fillText(fitText(ctx, player?.name || "-", 320), 250, y + 28);
    ctx.fillStyle = "#9aa8c2";
    ctx.font = "700 23px Arial, Microsoft JhengHei, sans-serif";
    ctx.fillText(resultStatText(resolved, side), 250, y + 62);
    if (team) {
      const pillX = 690;
      const pillY = y + 7;
      drawRoundedRect(ctx, pillX, pillY, 300, 48, 24);
      ctx.fillStyle = teamPillColor(team.teamName);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = "900 25px Arial, Microsoft JhengHei, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(fitText(ctx, `${team.teamName} ${team.year}`, 250), pillX + 150, pillY + 32);
      ctx.textAlign = "left";
    }
    ctx.strokeStyle = "rgba(124, 144, 184, 0.24)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(92, y + 82);
    ctx.lineTo(990, y + 82);
    ctx.stroke();
  }

  function buildLineupCanvas(playerResult) {
    const roster = expandRoster(playerResult.roster);
    const sections = [
      { title: "野手", slots: HITTER_SLOTS, side: "hitters" },
      { title: "投手", slots: PITCHER_SLOTS, side: "pitchers" },
    ];
    const rowCount = HITTER_SLOTS.length + PITCHER_SLOTS.length;
    const width = 1080;
    const height = 470 + rowCount * 86 + sections.length * 64;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    const bg = ctx.createLinearGradient(0, 0, 0, height);
    bg.addColorStop(0, "#071022");
    bg.addColorStop(0.52, "#0d1931");
    bg.addColorStop(1, "#071022");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = "rgba(216, 185, 102, 0.36)";
    ctx.lineWidth = 3;
    drawRoundedRect(ctx, 54, 54, width - 108, height - 108, 28);
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.fillStyle = "#ead27a";
    ctx.font = "900 44px Arial, Microsoft JhengHei, sans-serif";
    ctx.fillText("你的戰績圖", width / 2, 124);
    ctx.fillStyle = "#f4df9a";
    ctx.font = "900 104px Arial, Microsoft JhengHei, sans-serif";
    ctx.fillText(`${playerResult.w}-${playerResult.l}`, width / 2, 240);
    ctx.fillStyle = "#d8e0f0";
    ctx.font = "800 36px Arial, Microsoft JhengHei, sans-serif";
    ctx.fillText(`${gradeFor(playerResult.score)} 級球隊 · ${playerResult.n}`, width / 2, 296);
    ctx.fillStyle = "#8f9db8";
    ctx.font = "700 27px Arial, Microsoft JhengHei, sans-serif";
    ctx.fillText(`打線 ${gradeFor(playerResult.ratings.offense)} · 先發 ${gradeFor(playerResult.ratings.rotation)} · 牛棚 ${gradeFor(playerResult.ratings.bullpen)} · 板凳 ${gradeFor(playerResult.ratings.bench)}`, width / 2, 342);
    ctx.textAlign = "left";

    let y = 410;
    sections.forEach((section) => {
      ctx.fillStyle = "#ead27a";
      ctx.font = "900 35px Arial, Microsoft JhengHei, sans-serif";
      ctx.fillText(section.title, 92, y);
      y += 28;
      section.slots.forEach((slot) => {
        const playerId = roster[slot.id];
        drawLineupRow(ctx, y, slot, playerId ? playerById(playerId) : null, section.side);
        y += 86;
      });
      y += 44;
    });

    ctx.textAlign = "center";
    ctx.fillStyle = "#6f7d99";
    ctx.font = "700 24px Arial, Microsoft JhengHei, sans-serif";
    ctx.fillText("CPBL Draft Challenge · 官方公開資料衍生 · 非官方同人作品", width / 2, height - 72);
    ctx.textAlign = "left";
    return canvas;
  }

  function downloadLineupImage(resultIndex) {
    const playerResult = sortedResults()[Number(resultIndex)];
    if (!playerResult) return;
    const canvas = buildLineupCanvas(playerResult);
    const safeName = String(playerResult.n || "lineup").replace(/[\\/:*?"<>|]/g, "-");
    const url = canvas.toDataURL("image/png");
    const link = document.createElement("a");
    link.href = url;
    link.download = `cpbl-draft-${safeName}-${playerResult.w}-${playerResult.l}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  function renderResults() {
    const players = sortedResults();
    const canShare = state.challengePlayers.length < 4;
    const url = canShare ? shareUrl() : "";
    return `
      <main class="results-screen">
        <div class="topbar">
          <button class="ghost-button" data-action="home">新挑戰</button>
          <div class="mode-pill">${MODE_LABELS[state.mode].title}｜${MODE_LABELS[state.mode].zh}</div>
        </div>
        <section class="scoreboard">
          <span class="eyebrow">Final</span>
          <h1>戰績排名</h1>
          <div class="ranking-grid">
            ${players.map((player, index) => `
              <article class="ranking-card ${index === 0 ? "winner" : ""}">
                <span class="rank-no">#${index + 1}</span>
                <h2>${escapeHtml(player.n)}</h2>
                <div class="record">${player.w} 勝 ${player.l} 敗</div>
                <div class="score-line">總評 ${gradeFor(player.score)}</div>
                <div class="rating-grid">
                  <span>打線 <b>${gradeFor(player.ratings.offense)}</b></span>
                  <span>輪值 <b>${gradeFor(player.ratings.rotation)}</b></span>
                  <span>牛棚 <b>${gradeFor(player.ratings.bullpen)}</b></span>
                  <span>板凳 <b>${gradeFor(player.ratings.bench)}</b></span>
                </div>
                <button class="download-button" data-action="download-lineup" data-result="${index}">下載陣容圖</button>
              </article>
            `).join("")}
          </div>
        </section>
        ${canShare ? `
          <section class="share-panel">
            <div>
              <span class="eyebrow">Relay</span>
              <h2>分享給下一位朋友</h2>
            </div>
            <div class="share-row">
              <input id="share-link" class="text-input" readonly value="${escapeHtml(url)}" />
              <button class="primary-button" data-action="copy-share">複製</button>
              <button class="ghost-button" data-action="open-share">測試朋友流程</button>
            </div>
          </section>
        ` : `
          <section class="share-panel">
            <div>
              <span class="eyebrow">Complete</span>
              <h2>四人挑戰完成</h2>
            </div>
          </section>
        `}
        <section class="compare-grid">
          ${players.map((player, index) => `
            <article class="result-detail">
              <div class="result-heading">
                <h2>${escapeHtml(player.n)} · ${player.w}-${player.l}</h2>
                <div class="result-actions">
                  <span>總評 ${gradeFor(player.score)}</span>
                  <button class="download-button compact" data-action="download-lineup" data-result="${index}">下載圖</button>
                </div>
              </div>
              ${renderResultRoster(player)}
              <details class="pick-detail">
                <summary>每輪選秀紀錄</summary>
                ${renderPickLog(player)}
              </details>
            </article>
          `).join("")}
        </section>
      </main>
    `;
  }

  function render() {
    if (!DATA || !DATA.teams || !DATA.teams.length) {
      app.innerHTML = `<main class="home-screen"><section class="home-card"><h1>找不到遊戲資料</h1></section></main>`;
      return;
    }
    if (!DATA.teamsById) {
      DATA.teamsById = {};
      DATA.teams.forEach((team) => {
        DATA.teamsById[team.id] = team;
      });
    }
    if (state.screen === "join") app.innerHTML = renderJoin();
    else if (state.screen === "draft") app.innerHTML = renderDraft();
    else if (state.screen === "results") app.innerHTML = renderResults();
    else app.innerHTML = renderHome();
  }

  app.addEventListener("click", (event) => {
    const target = event.target.closest("[data-action]");
    if (!target) return;
    const action = target.dataset.action;
    if (action === "home") {
      state.screen = "home";
      state.error = "";
      history.replaceState(null, "", location.pathname);
      render();
    }
    if (action === "start-new") startNewGame();
    if (action === "join-challenge") joinChallenge();
    if (action === "tab") {
      state.activeTab = target.dataset.tab;
      render();
    }
    if (action === "sort-candidates") {
      state.scoutSort[state.activeTab] = target.dataset.sort;
      render();
    }
    if (action === "toggle-roster") {
      state.rosterOpen = !state.rosterOpen;
      render();
    }
    if (action === "pick") addPick(target.dataset.player, target.dataset.side, target.dataset.slot);
    if (action === "remove-pick") removeRoundPick(target.dataset.slot);
    if (action === "move-slot") moveRosterSlot(target.dataset.from, target.dataset.to);
    if (action === "complete-round") completeRound();
    if (action === "copy-share") copyShare();
    if (action === "open-share") openShareForTesting();
    if (action === "download-lineup") downloadLineupImage(target.dataset.result);
  });

  window.addEventListener("hashchange", () => {
    if (loadChallengeFromHash()) render();
  });

  loadChallengeFromHash();
  render();
})();
