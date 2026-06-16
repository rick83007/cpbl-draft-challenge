#!/usr/bin/env python3
"""
Build a static CPBL Draft Challenge data file.

The generated file is meant to be committed with the static site:
    data/game-data.js

This script uses public CPBL pages and should be run politely.
"""

from __future__ import annotations

import argparse
import http.cookiejar
import json
import math
import re
import time
import urllib.parse
import urllib.request
from collections import defaultdict
from html.parser import HTMLParser
from pathlib import Path


BASE = "https://www.cpbl.com.tw"
TEAM_CODES = {
    "中信兄弟": "ACN",
    "兄弟": "ACN",
    "中信": "ACN",
    "統一7-ELEVEn獅": "ADD",
    "統一": "ADD",
    "樂天桃猿": "AJL",
    "Lamigo": "AJL",
    "Lamigo桃猿": "AJL",
    "桃猿": "AJL",
    "富邦悍將": "AEO",
    "義大": "AEO",
    "興農": "AEO",
    "味全龍": "AAA",
    "味全": "AAA",
    "台鋼雄鷹": "AKP",
    "台鋼": "AKP",
    "三商": "TIG",
    "俊國": "TIG",
    "誠泰": "COB",
    "第一金剛": "KON",
    "La New": "LAN",
    "米迪亞": "DEA",
}

POSITION_MAP = {
    "捕手": "C",
    "一壘手": "1B",
    "二壘手": "2B",
    "三壘手": "3B",
    "游擊手": "SS",
    "外野手": "OF",
    "左外野手": "OF",
    "中外野手": "OF",
    "右外野手": "OF",
}


class TableParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.rows = []
        self._in_row = False
        self._in_cell = False
        self._cell_text = []
        self._row = []
        self._cell_acnt = None

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "tr":
            self._in_row = True
            self._row = []
        elif self._in_row and tag in ("td", "th"):
            self._in_cell = True
            self._cell_text = []
            self._cell_acnt = None
        elif self._in_cell and tag == "a":
            href = attrs.get("href", "")
            match = re.search(r"acnt=([0-9]+)", href, re.I)
            if match:
                self._cell_acnt = match.group(1)

    def handle_endtag(self, tag):
        if tag in ("td", "th") and self._in_cell:
            text = " ".join(part.strip() for part in self._cell_text if part.strip())
            self._row.append({"text": normalize_text(text), "acnt": self._cell_acnt})
            self._in_cell = False
        elif tag == "tr" and self._in_row:
            if self._row:
                self.rows.append(self._row)
            self._in_row = False

    def handle_data(self, data):
        if self._in_cell:
            self._cell_text.append(data)


class CpblClient:
    def __init__(self, delay: float):
        self.delay = delay
        self.jar = http.cookiejar.CookieJar()
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.jar))
        self.last_request = 0.0

    def request(self, url: str, data=None, headers=None, referer=None) -> str:
        elapsed = time.time() - self.last_request
        if elapsed < self.delay:
            time.sleep(self.delay - elapsed)
        all_headers = {
            "User-Agent": "Mozilla/5.0 CPBLDraftChallengeBuilder/1.0",
            "Accept-Language": "zh-TW,zh;q=0.9,en;q=0.7",
        }
        if referer:
            all_headers["Referer"] = referer
            all_headers["Origin"] = BASE
        if headers:
            all_headers.update(headers)
        body = None
        if data is not None:
            body = urllib.parse.urlencode(data).encode("utf-8")
            all_headers["Content-Type"] = "application/x-www-form-urlencoded; charset=UTF-8"
        req = urllib.request.Request(url, data=body, headers=all_headers)
        with self.opener.open(req, timeout=40) as response:
            self.last_request = time.time()
            return response.read().decode("utf-8", errors="replace")


def normalize_text(text: str) -> str:
    text = re.sub(r"\s+", " ", text or "").strip()
    return text.replace("▲", "").strip()


def first_number(value, default=0.0):
    match = re.search(r"-?[0-9]+(?:\.[0-9]+)?", str(value or ""))
    if not match:
        return default
    if "." in match.group(0):
        return float(match.group(0))
    return int(match.group(0))


def ip_to_outs(value) -> int:
    text = str(value or "0").strip()
    if "." not in text:
        return int(first_number(text, 0)) * 3
    whole, frac = text.split(".", 1)
    return int(first_number(whole, 0)) * 3 + int(first_number(frac[:1], 0))


def outs_to_ip(outs: int) -> str:
    return f"{outs // 3}.{outs % 3}"


def parse_token(html: str) -> str:
    match = re.search(r'name="__RequestVerificationToken"\s+type="hidden"\s+value="([^"]+)"', html)
    if not match:
        raise RuntimeError("verification token not found")
    return match.group(1)


def endpoint_token(html: str, endpoint: str) -> str:
    pattern = re.escape(endpoint) + r"[\s\S]{0,1000}?RequestVerificationToken:\s*'([^']+)'"
    matches = re.findall(pattern, html)
    if not matches:
        raise RuntimeError(f"endpoint token not found for {endpoint}")
    return matches[-1]


def parse_table_rows(html: str):
    parser = TableParser()
    parser.feed(html)
    return parser.rows


def player_rows(html: str):
    out = []
    for row in parse_table_rows(html):
        acnt_idx = next((i for i, cell in enumerate(row) if cell.get("acnt")), -1)
        if acnt_idx < 0 or len(row) < acnt_idx + 8:
            continue
        if acnt_idx == 0:
            parsed = split_rank_team_player(row[0]["text"])
            if not parsed:
                continue
            rank, team, name = parsed
        else:
            rank_text = row[0]["text"]
            if not re.match(r"^[0-9]+$", rank_text):
                continue
            rank = int(rank_text)
            team = row[acnt_idx - 1]["text"]
            name = row[acnt_idx]["text"]
        out.append({
            "rank": rank,
            "team": team,
            "name": name,
            "acnt": row[acnt_idx]["acnt"],
            "stats": [cell["text"] for cell in row[acnt_idx + 1:]],
        })
    return out


def split_rank_team_player(text: str):
    match = re.match(r"^([0-9]+)\s+(.+)$", text)
    if not match:
        return None
    rank = int(match.group(1))
    rest = match.group(2).strip()
    for team in sorted(TEAM_CODES, key=len, reverse=True):
        prefix = team + " "
        if rest.startswith(prefix):
            return rank, team, rest[len(prefix):].strip()
    parts = rest.split(" ", 1)
    if len(parts) == 2:
        return rank, parts[0], parts[1]
    return None


def fetch_recordall(client: CpblClient, year: int, position: str, sortby: str):
    session_url = f"{BASE}/stats/recordall?kindcode=A&year={year}&position={position}&online=01&PageSize=30"
    html = client.request(session_url)
    token = parse_token(html)
    rows = []
    page = 0
    while True:
        form = {
            "__RequestVerificationToken": token,
            "ExecAction": "Q",
            "IndexOfPages": str(page),
            "Sortby": sortby,
            "KindCode": "A",
            "Year": str(year),
            "Online": "01",
            "Position": position,
            "DefenceType": "99",
            "PageSize": "30",
        }
        page_html = client.request(f"{BASE}/stats/recordallaction", data=form, referer=session_url)
        page_rows = player_rows(page_html)
        rows.extend(page_rows)
        paging = re.search(r'cur-paging="([0-9]+)"\s+total-paging="([0-9]+)"', page_html)
        if paging:
            if int(paging.group(1)) >= int(paging.group(2)):
                break
        elif len(page_rows) < 30:
            break
        page += 1
        if page > 20:
            break
    deduped = {}
    for row in rows:
        deduped[(row["acnt"], row["team"])] = row
    return list(deduped.values())


def parse_hitter(row, year: int):
    stats = row["stats"]
    if len(stats) < 32:
        return None
    pa = int(first_number(stats[2], 0))
    if pa < 80:
        return None
    return {
        "year": year,
        "team": row["team"],
        "teamCode": team_code(row["team"]),
        "acnt": row["acnt"],
        "name": row["name"],
        "pa": pa,
        "avg": float(first_number(stats[0], 0)),
        "g": int(first_number(stats[1], 0)),
        "obp": float(first_number(stats[22], 0)),
        "slg": float(first_number(stats[23], 0)),
        "ops": float(first_number(stats[24], 0)),
        "hr": int(first_number(stats[10], 0)),
        "xbh": int(first_number(stats[12], 0)),
        "bb_pct": float(first_number(stats[29], 0)),
        "k_pct": float(first_number(stats[28], 0)),
        "ops_plus": float(first_number(stats[27], 100)),
        "sb": int(first_number(stats[20], 0)),
        "cs": int(first_number(stats[21], 0)),
    }


def parse_pitcher(row, year: int):
    stats = row["stats"]
    if len(stats) < 35:
        return None
    outs = ip_to_outs(stats[12])
    g = int(first_number(stats[1], 0))
    if outs < 60 and g < 20:
        return None
    return {
        "year": year,
        "team": row["team"],
        "teamCode": team_code(row["team"]),
        "acnt": row["acnt"],
        "name": row["name"],
        "era": float(first_number(stats[0], 0)),
        "g": g,
        "gs": int(first_number(stats[2], 0)),
        "relief": int(first_number(stats[3], 0)),
        "w": int(first_number(stats[6], 0)),
        "l": int(first_number(stats[7], 0)),
        "sv": int(first_number(stats[8], 0)),
        "hld": int(first_number(stats[9], 0)),
        "ipOuts": outs,
        "ip": outs_to_ip(outs),
        "k": int(first_number(stats[20], 0)),
        "whip": float(first_number(stats[23], 0)),
        "k_pct": float(first_number(stats[30], 0)),
        "bb_pct": float(first_number(stats[31], 0)),
        "fip": float(first_number(stats[33], 0)),
        "era_plus": float(first_number(stats[34], 100)),
    }


def team_code(team_name: str) -> str:
    return TEAM_CODES.get(team_name, re.sub(r"\W+", "", team_name)[:3].upper() or "UNK")


def fetch_defense(client: CpblClient, acnt: str, cache: dict):
    if acnt in cache:
        return cache[acnt]
    url = f"{BASE}/team/person?acnt={acnt}"
    html = client.request(url)
    token = endpoint_token(html, "/team/getdefencescore")
    headers = {"X-Requested-With": "XMLHttpRequest", "RequestVerificationToken": token}
    content = client.request(f"{BASE}/team/getdefencescore", data={"acnt": acnt, "kindCode": "A"}, headers=headers, referer=url)
    result = json.loads(content)
    data = json.loads(result.get("DefenceScore") or "{}") if result.get("Success") else {}
    cache[acnt] = data
    return data


def assign_positions(client: CpblClient, hitters: list[dict], quick: bool):
    cache = {}
    for index, hitter in enumerate(hitters, start=1):
        positions = ["DH"]
        if not quick:
            try:
                data = fetch_defense(client, hitter["acnt"], cache)
                rows = []
                for group in data.values():
                    group_rows = group if isinstance(group, list) else [group]
                    for row in group_rows:
                        if str(row.get("Year")) == str(hitter["year"]):
                            if row.get("TeamAbbrName") == hitter["team"] or len(data) == 1:
                                rows.append(row)
                if not rows:
                    for group in data.values():
                        for row in (group if isinstance(group, list) else [group]):
                            if str(row.get("Year")) == str(hitter["year"]):
                                rows.append(row)
                mapped = []
                for row in rows:
                    pos = POSITION_MAP.get(row.get("DefendStationName"))
                    if not pos:
                        continue
                    games = int(first_number(row.get("TotalGames"), 0))
                    total = int(first_number(row.get("TotalYearGames"), 0)) or games
                    mapped.append((pos, games, total))
                if mapped:
                    mapped.sort(key=lambda item: item[1], reverse=True)
                    primary = mapped[0]
                    if primary[1] >= 5:
                        positions.append(primary[0])
                    for pos, games, total in mapped[1:]:
                        if games >= 10 and total and games / total >= 0.2:
                            positions.append(pos)
            except Exception as exc:
                print(f"warning: defense failed for {hitter['name']} {hitter['acnt']}: {exc}")
        hitter["positions"] = sorted(set(positions), key=lambda item: ["C", "1B", "2B", "3B", "SS", "OF", "DH"].index(item) if item in ["C", "1B", "2B", "3B", "SS", "OF", "DH"] else 99)
        if index % 50 == 0:
            print(f"  defense {index}/{len(hitters)}")


def percentile(value, values, high_good=True):
    clean = sorted(v for v in values if isinstance(v, (int, float)) and not math.isnan(v))
    if len(clean) <= 1:
        return 50.0
    rank = sum(1 for v in clean if v <= value)
    pct = (rank - 1) / (len(clean) - 1) * 100
    return pct if high_good else 100 - pct


def score_players(hitters: list[dict], pitchers: list[dict]):
    hitters_by_year = defaultdict(list)
    hitters_by_year_pos = defaultdict(list)
    for hitter in hitters:
        hitters_by_year[hitter["year"]].append(hitter)
        for pos in hitter["positions"]:
            if pos != "DH":
                hitters_by_year_pos[(hitter["year"], pos)].append(hitter)

    for hitter in hitters:
        candidate_positions = [pos for pos in hitter["positions"] if pos != "DH"] or ["DH"]
        best = 50.0
        for pos in candidate_positions:
            league = hitters_by_year[hitter["year"]]
            same = hitters_by_year_pos.get((hitter["year"], pos), league)

            def blend(metric, high=True):
                same_pct = percentile(hitter[metric], [p[metric] for p in same], high)
                league_pct = percentile(hitter[metric], [p[metric] for p in league], high)
                return 0.7 * same_pct + 0.3 * league_pct

            prod = blend("ops_plus")
            obp = (blend("obp") + blend("bb_pct")) / 2
            hr_pa = hitter["hr"] / hitter["pa"]
            xbh_pa = hitter["xbh"] / hitter["pa"]
            for p in hitters:
                p["_hr_pa"] = p["hr"] / p["pa"]
                p["_xbh_pa"] = p["xbh"] / p["pa"]
            power = (blend("slg") + blend("_hr_pa") + blend("_xbh_pa")) / 3
            attempts = hitter["sb"] + hitter["cs"]
            hitter["_sb_pa"] = hitter["sb"] / hitter["pa"]
            hitter["_sb_pct"] = hitter["sb"] / attempts if attempts else 0.45
            for p in hitters:
                pa = p["pa"]
                att = p["sb"] + p["cs"]
                p["_sb_pa"] = p["sb"] / pa
                p["_sb_pct"] = p["sb"] / att if att else 0.45
            run = (blend("_sb_pa") + blend("_sb_pct")) / 2
            durable = percentile(hitter["pa"], [p["pa"] for p in league])
            raw = 0.65 * prod + 0.15 * obp + 0.10 * power + 0.05 * run + 0.05 * durable
            best = max(best, raw)
        rel = min(1, hitter["pa"] / 300)
        hitter["reliability"] = round(rel, 2)
        hitter["score"] = round(50 + rel * (best - 50), 1)

    team_saves = defaultdict(int)
    for pitcher in pitchers:
        team_saves[(pitcher["year"], pitcher["teamCode"])] += pitcher["sv"]

    by_year_role = defaultdict(list)
    for pitcher in pitchers:
        roles = []
        if pitcher["gs"] >= 5:
            roles.append("SP")
        if pitcher["relief"] >= 10 or pitcher["hld"] >= 5:
            roles.append("RP")
        pitcher["roles"] = roles
        pitcher["_kbb"] = pitcher["k_pct"] - pitcher["bb_pct"]

    for (year, team), group in groupby_team_year(pitchers).items():
        max_sv = max((p["sv"] for p in group), default=0)
        if max_sv >= 5:
            for pitcher in group:
                if pitcher["sv"] == max_sv and pitcher["relief"] >= 10:
                    pitcher["roles"].append("CL")

    for pitcher in pitchers:
        if not pitcher["roles"]:
            pitcher["roles"] = ["SP"] if pitcher["gs"] >= pitcher["relief"] else ["RP"]
        pitcher["roles"] = sorted(set(pitcher["roles"]), key=lambda item: ["SP", "RP", "CL"].index(item))
        for role in pitcher["roles"]:
            by_year_role[(pitcher["year"], role)].append(pitcher)

    for pitcher in pitchers:
        best = 50.0
        for role in pitcher["roles"]:
            group = by_year_role[(pitcher["year"], role)]

            def pct(metric, high=True):
                return percentile(pitcher[metric], [p[metric] for p in group], high)

            era = pct("era_plus")
            fip = pct("fip", False)
            whip = pct("whip", False)
            kbb = pct("_kbb")
            if role == "SP":
                workload = (pct("ipOuts") + pct("gs")) / 2
                raw = 0.35 * era + 0.25 * fip + 0.15 * whip + 0.15 * kbb + 0.10 * workload
                rel = min(1, pitcher["ipOuts"] / 3 / 100)
            elif role == "CL":
                save_share = pitcher["sv"] / max(1, team_saves[(pitcher["year"], pitcher["teamCode"])])
                closer = 0.7 * pct("sv") + 0.3 * save_share * 100
                raw = 0.25 * era + 0.20 * fip + 0.15 * whip + 0.15 * kbb + 0.25 * closer
                rel = min(1, 0.7 * (pitcher["ipOuts"] / 3) / 45 + 0.3 * pitcher["relief"] / 45)
            else:
                workload = (pct("ipOuts") + pct("relief")) / 2
                leverage = (pct("hld") + pct("sv")) / 2
                raw = 0.30 * era + 0.25 * fip + 0.15 * whip + 0.15 * kbb + 0.10 * workload + 0.05 * leverage
                rel = min(1, 0.7 * (pitcher["ipOuts"] / 3) / 45 + 0.3 * pitcher["relief"] / 45)
            best = max(best, 50 + rel * (raw - 50))
            pitcher["reliability"] = round(rel, 2)
        pitcher["score"] = round(best, 1)


def groupby_team_year(players):
    groups = defaultdict(list)
    for player in players:
        groups[(player["year"], player["teamCode"])].append(player)
    return groups


def build_dataset(hitters, pitchers):
    teams = []
    for key in sorted(set(groupby_team_year(hitters)) | set(groupby_team_year(pitchers))):
        year, code = key
        team_hitters = [h for h in hitters if h["year"] == year and h["teamCode"] == code]
        team_pitchers = [p for p in pitchers if p["year"] == year and p["teamCode"] == code]
        if len(team_hitters) < 8 or len(team_pitchers) < 8:
            continue
        team_name = (team_hitters or team_pitchers)[0]["team"]
        team_id = f"{year}-{code}"
        teams.append({
            "id": team_id,
            "year": year,
            "teamName": team_name,
            "leagueLabel": "一軍例行賽",
            "hitters": [serialize_hitter(team_id, h) for h in sorted(team_hitters, key=lambda h: h["name"])],
            "pitchers": [serialize_pitcher(team_id, p) for p in sorted(team_pitchers, key=lambda p: p["name"])],
        })
    return teams


def serialize_hitter(team_id, h):
    return {
        "id": f"{team_id}-H-{h['acnt']}",
        "name": h["name"],
        "positions": h["positions"],
        "reliability": h["reliability"],
        "score": h["score"],
        "stats": {
            "pa": h["pa"],
            "avg": h["avg"],
            "obp": h["obp"],
            "slg": h["slg"],
            "ops": h["ops"],
            "hr": h["hr"],
            "sb": h["sb"],
        },
    }


def serialize_pitcher(team_id, p):
    return {
        "id": f"{team_id}-P-{p['acnt']}",
        "name": p["name"],
        "roles": p["roles"],
        "reliability": p["reliability"],
        "score": p["score"],
        "stats": {
            "g": p["g"],
            "gs": p["gs"],
            "ip": p["ip"],
            "ipOuts": p["ipOuts"],
            "era": p["era"],
            "whip": p["whip"],
            "k": p["k"],
            "sv": p["sv"],
            "hld": p["hld"],
        },
    }


def write_js(path: Path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    payload = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    path.write_text(f"window.CPBL_DRAFT_DATA={payload};\n", encoding="utf-8")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--start-year", type=int, default=1990)
    parser.add_argument("--end-year", type=int, default=2025)
    parser.add_argument("--out", default="data/game-data.js")
    parser.add_argument("--delay", type=float, default=0.25)
    parser.add_argument("--quick", action="store_true", help="skip per-player defense fetch and infer only DH eligibility")
    args = parser.parse_args()

    client = CpblClient(args.delay)
    hitters = []
    pitchers = []
    for year in range(args.start_year, args.end_year + 1):
        print(f"fetch {year} hitters")
        for row in fetch_recordall(client, year, "01", "02"):
            parsed = parse_hitter(row, year)
            if parsed:
                hitters.append(parsed)
        print(f"fetch {year} pitchers")
        for row in fetch_recordall(client, year, "02", "02"):
            parsed = parse_pitcher(row, year)
            if parsed:
                pitchers.append(parsed)

    print(f"eligible hitters before positions: {len(hitters)}")
    assign_positions(client, hitters, args.quick)
    hitters = [h for h in hitters if len(h["positions"]) > 1 or "DH" in h["positions"]]
    print(f"eligible hitters: {len(hitters)}")
    print(f"eligible pitchers: {len(pitchers)}")
    score_players(hitters, pitchers)
    teams = build_dataset(hitters, pitchers)
    data = {
        "dataVersion": f"cpbl-official-derived-{args.start_year}-{args.end_year}",
        "sourceNote": "資料衍生自中職官方公開成績與球員守備紀錄；戰力分數為本遊戲自訂算法。",
        "teams": teams,
    }
    write_js(Path(args.out), data)
    print(f"wrote {args.out}: {len(teams)} team-seasons")


if __name__ == "__main__":
    main()
