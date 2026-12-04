
import type {Entity, Language} from '../contract/model.js';
import {AliasIndex} from '../linguistics/link.js';
import {tokenize} from '../linguistics/tokens.js';
import type {
  Direction, DirectionCue, ExtractedSegment, Frame, NameMention,
  RouteAction, ScriptInput, SegmentEvent, SpatialSegmentInput,
} from './model.js';

/** 作品名识别：复用名录别名索引（重音折叠、最长词项），但不按展区过滤，保留同名候选。 */
export class SpatialNames {
  private readonly index: AliasIndex | null;

  constructor(entities?: readonly Entity[]) {
    this.index = entities && entities.length ? new AliasIndex([...entities]) : null;
  }

  mentions(text: string, language: Language): NameMention[] {
    if (!this.index) return [];
    const pseudo = {id: 'spatial', section: 'spatial', text, voice: 'catalogue' as const, required: false};
    return this.index.match(pseudo, language, tokenize(text)).map(m => ({
      start: m.span.start,
      end: m.span.end,
      quote: m.span.quote,
      candidates: [...m.candidates].sort(),
    }));
  }
}

interface RawHit {
  start: number;
  end: number;
  quote: string;
}

interface RawCue extends RawHit {
  direction: Direction;
  lexeme: string;
  frame: Frame;
  possessorSpan?: RawHit;
}

interface RawAction extends RawHit {
  action: RouteAction['action'];
  angleDelta?: number;
  targetCaseId?: string;
}

/** 重叠命中去重：保留跨度更长、起点更早的说法（例如“它右手边”优先于其中的“右手边”）。 */
function dedupe<T extends RawHit>(hits: T[]): T[] {
  const sorted = [...hits].sort((a, b) => a.start - b.start || (b.end - b.start) - (a.end - a.start));
  const kept: T[] = [];
  for (const hit of sorted) {
    if (kept.some(k => hit.start < k.end && k.start < hit.end)) continue;
    kept.push(hit);
  }
  return kept.sort((a, b) => a.start - b.start);
}

function matchAll(text: string, pattern: RegExp): RegExpMatchArray[] {
  return [...text.matchAll(pattern)];
}

const zhDirectionOf = (word: string): Direction => {
  if (word.includes('右')) return 'right';
  if (word.includes('左')) return 'left';
  if (word.includes('前')) return 'front';
  if (word.includes('后') || word.includes('背后')) return 'back';
  return 'opposite';
};

function extractZhCues(text: string): RawCue[] {
  const cues: RawCue[] = [];
  const possessive = /(?<possessor>它|她|他|其|该作品|这件作品|这件展品|《[^》\n]{1,40}》|“[^”\n]{1,40}”|「[^」\n]{1,40}」)\s*(?:的)?\s*(?<dir>右手边|右手侧|右手方|右边|右侧|右方|左手边|左手侧|左手方|左边|左侧|左方)/gu;
  for (const m of matchAll(text, possessive)) {
    const dir = m.groups!.dir;
    const possessor = m.groups!.possessor;
    const pStart = m.index! + m[0].indexOf(possessor);
    cues.push({
      start: m.index!, end: m.index! + m[0].length, quote: m[0],
      direction: zhDirectionOf(dir), lexeme: dir,
      frame: {type: 'work', possessorQuote: possessor, possessorStart: pStart,
        possessorEnd: pStart + possessor.length},
      possessorSpan: {start: pStart, end: pStart + possessor.length, quote: possessor},
    });
  }
  const bare = /(?<dir>右手边|右手侧|右手方|右边|右侧|右方|左手边|左手侧|左手方|左边|左侧|左方|正前方|正对面|前方|前面|正后方|身后|背后|后面|对面)/gu;
  for (const m of matchAll(text, bare)) {
    const dir = m.groups!.dir;
    cues.push({
      start: m.index!, end: m.index! + m[0].length, quote: m[0],
      direction: zhDirectionOf(dir), lexeme: dir,
      frame: {type: 'viewer'},
    });
  }
  return dedupe(cues);
}

function extractFrCues(text: string): RawCue[] {
  const cues: RawCue[] = [];
  // 法语原文含 À/à 等重音字母，使用 Unicode 字母边界而非 ASCII \b
  const startBoundary = '(?<![\\p{L}\\p{M}])';
  const endBoundary = '(?![\\p{L}\\p{M}])';
  // “à la droite/gauche de «Marée»”：参照对象是 de 后的作品/题名
  const dePossessive = new RegExp(
    startBoundary + 'à\\s+la\\s+(?<dir>droite|gauche)\\s+de\\s+'
    + '(?<possessor>(?:[«“][^»”]{1,40}[»”]|[A-ZÀ-ÿ][\\p{L}\\p{M}’\'.-]*(?:\\s+[A-ZÀ-ÿ][\\p{L}\\p{M}’\'.-]*){0,3}))'
    + endBoundary, 'giu');
  for (const m of matchAll(text, dePossessive)) {
    const dir = m.groups!.dir.toLowerCase() === 'droite' ? 'right' : 'left';
    const possessor = m.groups!.possessor;
    const pStart = m.index! + m[0].indexOf(possessor);
    cues.push({
      start: m.index!, end: m.index! + m[0].length, quote: m[0],
      direction: dir, lexeme: m.groups!.dir.toLowerCase(),
      frame: {type: 'work', possessorQuote: possessor, possessorStart: pStart,
        possessorEnd: pStart + possessor.length},
      possessorSpan: {start: pStart, end: pStart + possessor.length, quote: possessor},
    });
  }
  // 听话人所属：votre/ton/ta/vos → 观众参照系
  const listener = new RegExp(startBoundary + '(?:à\\s+)?(?<poss>votre|ton|ta|vos)\\s+(?<dir>droite|gauche)' + endBoundary, 'giu');
  for (const m of matchAll(text, listener)) {
    cues.push({
      start: m.index!, end: m.index! + m[0].length, quote: m[0],
      direction: m.groups!.dir.toLowerCase() === 'droite' ? 'right' : 'left',
      lexeme: m.groups!.dir.toLowerCase(),
      frame: {type: 'viewer', possessorQuote: m.groups!.poss},
    });
  }
  // 第三人称所属：sa/son/ses/leur → 作品或前文实体参照系（锚点待解析）
  const third = new RegExp(startBoundary + '(?:à\\s+)?(?<poss>sa|son|ses|leur|leurs)\\s+(?<dir>droite|gauche)' + endBoundary, 'giu');
  for (const m of matchAll(text, third)) {
    cues.push({
      start: m.index!, end: m.index! + m[0].length, quote: m[0],
      direction: m.groups!.dir.toLowerCase() === 'droite' ? 'right' : 'left',
      lexeme: m.groups!.dir.toLowerCase(),
      frame: {type: 'work', possessorQuote: m.groups!.poss},
    });
  }
  // 无所属的 deictic “à droite / à gauche”：按当前听众站位解释
  const bare = new RegExp(startBoundary + 'à\\s+(?<dir>droite|gauche)' + endBoundary, 'giu');
  for (const m of matchAll(text, bare)) {
    cues.push({
      start: m.index!, end: m.index! + m[0].length, quote: m[0],
      direction: m.groups!.dir.toLowerCase() === 'droite' ? 'right' : 'left',
      lexeme: m.groups!.dir.toLowerCase(),
      frame: {type: 'viewer'},
    });
  }
  return dedupe(cues);
}

function extractZhActions(text: string): RawAction[] {
  const actions: RawAction[] = [];
  const rules: Array<{pattern: RegExp; action: RouteAction['action']; angleDelta?: number}> = [
    {pattern: /绕到展柜对面|绕到[^，。；！？\n]{0,10}对面|绕[到过][^，。；！？\n]{0,12}?对面/gu, action: 'move-around'},
    {pattern: /转过身来|转过身去|转过身|转身|向后转|掉头/gu, action: 'turn-about', angleDelta: 180},
    {pattern: /向右转|朝右转|右转/gu, action: 'turn-right', angleDelta: -90},
    {pattern: /向左转|朝左转|左转/gu, action: 'turn-left', angleDelta: 90},
    {pattern: /面向\s*(?:T\s*号)?展柜|面朝\s*(?:T\s*号)?展柜|面对\s*(?:T\s*号)?展柜/gu, action: 'align-case'},
  ];
  for (const rule of rules) {
    for (const m of matchAll(text, rule.pattern)) {
      actions.push({
        start: m.index!, end: m.index! + m[0].length, quote: m[0],
        action: rule.action, angleDelta: rule.angleDelta,
      });
    }
  }
  return dedupe(actions);
}

function extractFrActions(text: string): RawAction[] {
  const actions: RawAction[] = [];
  const startBoundary = '(?<![\\p{L}\\p{M}])';
  const endBoundary = '(?![\\p{L}\\p{M}])';
  const rules: Array<{pattern: RegExp; action: RouteAction['action']; angleDelta?: number}> = [
    {pattern: new RegExp(startBoundary + '(?:contournez\\s+la\\s+vitrine|contourner\\s+la\\s+vitrine|passer\\s+de\\s+l’\\s?autre\\s+côté)' + endBoundary, 'giu'),
      action: 'move-around'},
    {pattern: new RegExp(startBoundary + '(?:tournez-vous|retournez-vous|se\\s+retourner|faites\\s+un\\s+demi-tour)' + endBoundary, 'giu'),
      action: 'turn-about', angleDelta: 180},
    {pattern: new RegExp(startBoundary + '(?:tournez\\s+à\\s+droite|tourner\\s+à\\s+droite)' + endBoundary, 'giu'),
      action: 'turn-right', angleDelta: -90},
    {pattern: new RegExp(startBoundary + '(?:tournez\\s+à\\s+gauche|tourner\\s+à\\s+gauche)' + endBoundary, 'giu'),
      action: 'turn-left', angleDelta: 90},
    {pattern: new RegExp(startBoundary + '(?:face\\s+à\\s+la\\s+vitrine|faites\\s+face\\s+à\\s+la\\s+vitrine|face\\s+à\\s+elle)' + endBoundary, 'giu'),
      action: 'align-case'},
  ];
  for (const rule of rules) {
    for (const m of matchAll(text, rule.pattern)) {
      actions.push({
        start: m.index!, end: m.index! + m[0].length, quote: m[0],
        action: rule.action, angleDelta: rule.angleDelta,
      });
    }
  }
  return dedupe(actions);
}

export function extractSegment(
  segment: SpatialSegmentInput,
  language: Language,
  names: SpatialNames,
): ExtractedSegment {
  const text = segment.text;
  const mentions = names.mentions(text, language);
  const rawActions = language === 'zh' ? extractZhActions(text) : extractFrActions(text);
  const rawCues = language === 'zh' ? extractZhCues(text) : extractFrCues(text);

  // 方位说法若与动作说法重叠（如“绕到对面”中的“对面”），以动作经过为准，不另报方位。
  const actionSpans = rawActions;
  const cues = rawCues.filter(c => !actionSpans.some(a => c.start < a.end && a.start < c.end));

  const cueEvents: DirectionCue[] = cues.map((c, i) => {
    const frame: Frame = {...c.frame};
    if (frame.type === 'work' && c.possessorSpan) {
      const overlap = mentions.filter(m => m.start < c.possessorSpan!.end && c.possessorSpan!.start < m.end);
      if (overlap.length) frame.possessorCandidates = [...new Set(overlap.flatMap(m => m.candidates))].sort();
    }
    const targetName = mentions
      .filter(m => m.start >= c.end)
      .sort((a, b) => a.start - b.start)[0];
    return {
      kind: 'direction' as const,
      id: `${segment.id}#cue${i + 1}`,
      segmentId: segment.id,
      language,
      direction: c.direction,
      lexeme: c.lexeme,
      quote: c.quote,
      start: c.start, end: c.end,
      frame,
      ...(targetName ? {targetName} : {}),
    };
  });

  const actionEvents: RouteAction[] = rawActions.map((a, i) => ({
    kind: 'action' as const,
    id: `${segment.id}#act${i + 1}`,
    segmentId: segment.id,
    language,
    action: a.action,
    quote: a.quote,
    start: a.start, end: a.end,
    ...(a.angleDelta !== undefined ? {angleDelta: a.angleDelta} : {}),
    ...(a.targetCaseId ? {targetCaseId: a.targetCaseId} : {}),
  }));

  const events: SegmentEvent[] = [...cueEvents, ...actionEvents]
    .sort((a, b) => a.start - b.start || (a.kind === 'action' ? -1 : 1));
  // 统一事件编号按原文先后
  events.forEach((event, i) => {
    event.id = `${segment.id}#e${i + 1}`;
  });

  return {input: segment, events, mentions};
}

export interface ExtractedScript {
  input: ScriptInput;
  segments: ExtractedSegment[];
}

export function extractScript(script: ScriptInput, names: SpatialNames): ExtractedScript {
  return {
    input: script,
    segments: script.segments.map(segment => extractSegment(segment, script.language, names)),
  };
}

export function extractAllScripts(scripts: readonly ScriptInput[], entities?: readonly Entity[]):
  Map<string, ExtractedScript> {
  const names = new SpatialNames(entities);
  return new Map(scripts.map(s => [s.id, extractScript(s, names)]));
}
