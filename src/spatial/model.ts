
import type {Language} from '../contract/model.js';
import {
  amount, entries, flag, key, oneOf, shape, text, unique,
} from '../contract/read.js';

/** 平面坐标：x 向东、y 向北，单位米；角度为度，0° = +x（东），逆时针为正。 */
export interface Vec2 {
  x: number;
  y: number;
}

export type Direction = 'right' | 'left' | 'front' | 'back' | 'opposite';
export type FrameType = 'viewer' | 'work' | 'case' | 'unresolved';
export type ActionKind =
  | 'turn-about'
  | 'turn-right'
  | 'turn-left'
  | 'align-case'
  | 'move-around';

export type ContrastAxis = 'opposite-orientation' | 'artwork-self' | 'cross-segment-turn';

export interface NameMention {
  start: number;
  end: number;
  quote: string;
  /** 名录中的作品实体候选编号（同名时可能有多个） */
  candidates: string[];
}

export interface Frame {
  type: FrameType;
  /** 原句中指示参照对象的词，如“它”“《潮纹》”“sa”“la vitrine” */
  possessorQuote?: string;
  possessorStart?: number;
  possessorEnd?: number;
  /** 同句题名匹配到的实体候选 */
  possessorCandidates?: string[];
  /** 对照运行或跨句回指后确定的锚点 */
  anchorWorkId?: string;
  anchorCaseId?: string;
}

export interface DirectionCue {
  kind: 'direction';
  id: string;
  segmentId: string;
  language: Language;
  direction: Direction;
  /** 方位词词目，如 right-hand / right */
  lexeme: string;
  /** 原句中的指示说法原文（含“它右手边”“à votre droite”等），原样保留 */
  quote: string;
  start: number;
  end: number;
  frame: Frame;
  /** 同句中被指引的作品名，如《潮纹》/«Marée» */
  targetName?: NameMention;
}

export interface RouteAction {
  kind: 'action';
  id: string;
  segmentId: string;
  language: Language;
  action: ActionKind;
  /** 动作说法原文，如“转过身去”“Tournez-vous” */
  quote: string;
  start: number;
  end: number;
  /** 转身动作对朝向角的增量（度） */
  angleDelta?: number;
  targetCaseId?: string;
}

export type SegmentEvent = DirectionCue | RouteAction;

export interface ExtractedSegment {
  input: SpatialSegmentInput;
  events: SegmentEvent[];
  mentions: NameMention[];
}

export interface SpatialSegmentInput {
  id: string;
  text: string;
}

export type ScriptKind = 'source' | 'translation' | 'probe';

export interface ScriptInput {
  id: string;
  language: Language;
  kind: ScriptKind;
  variant?: string;
  purpose?: string;
  /** 所属参观起点配置（旧入口 / 另一起点） */
  startPoint?: string;
  /** 对照脚本未绑定起点时显式给出的初始站位 */
  initialStanceId?: string;
  initialCandidateSetId?: string;
  segments: SpatialSegmentInput[];
}

export interface CaseLayout {
  id: string;
  label: string;
  center: Vec2;
  length?: number;
  depth?: number;
  /** 展柜自身正面朝向（度），用于展柜参照系 */
  frontAngle?: number;
}

export interface SlotLayout {
  id: string;
  caseId: string;
  /** 展柜上的展品位置对应的名录作品编号 */
  workId: string;
  label: string;
  position: Vec2;
  /** 作品自身朝向（作品“面朝”的方向，度） */
  orientation: {
    frontAngle: number;
    note?: string;
  };
}

export interface Stance {
  id: string;
  label: string;
  position: Vec2;
  /** 该站位上面向的方向（度） */
  facingAngle: number;
  caseId?: string;
  side?: 'south' | 'north' | 'east' | 'west';
  note?: string;
}

export interface CandidateSet {
  id: string;
  label: string;
  stanceIds: string[];
  note?: string;
}

export interface LayoutConfig {
  provenance?: {
    providedBy: string;
    status: string;
    note?: string;
  };
  coordinateSystem: {
    axis: string;
    angleZero: string;
    positiveRotation: string;
    rightOfFacing: string;
  };
  /** 方位判定的侧向死区（度）：|相对方位角| 小于该值视为正前/正后轴 */
  sideDeadZoneDegrees: number;
  /** 视野锥（度）：相对朝向的最大偏角，超过视为不在可指范围 */
  viewConeDegrees: number;
  cases: CaseLayout[];
  slots: SlotLayout[];
  stances: Stance[];
  candidateSets: CandidateSet[];
}

export interface CatalogueRef {
  language: Language;
  passageIds: string[];
}

export interface Qualification {
  manuscriptStatus: 'active' | 'draft' | 'archived';
  /** 稿件是否必收 */
  required: boolean;
  /** 是否具备出刊/上线资格（配置中登记的资格，不被空间核对改写） */
  releaseEligible: boolean;
  reviewer?: string;
  note?: string;
  /** 与现有中法展签系统段落的绑定（资格凭证） */
  catalogueRefs: CatalogueRef[];
}

export interface StartPointConfig {
  id: string;
  label: string;
  stanceId?: string;
  candidateSetId?: string;
  manuscriptId: string;
  translationScriptIds: string[];
  qualification: Qualification;
  note?: string;
}

export interface AlignmentGroup {
  id?: string;
  zh: string[];
  fr: string[];
  note?: string;
}

export interface Comparison {
  id: string;
  label: string;
  zhScript: string;
  frScript: string;
  stanceId?: string;
  groups: AlignmentGroup[];
}

export interface ContrastCase {
  id: string;
  axis: ContrastAxis;
  description: string;
  scriptId?: string;
  segmentId?: string;
  stanceIds?: string[];
  anchorWorkId?: string;
  baselineScriptId?: string;
  baselineSegmentId?: string;
  baselineStanceId?: string;
  /** cross-segment-turn 轴关联的对照编号 */
  comparisonId?: string;
}

export interface RoutesConfig {
  version: number;
  layoutRef: string;
  startPoints: StartPointConfig[];
  candidateStartPoints: StartPointConfig[];
  scripts: ScriptInput[];
  comparisons: Comparison[];
  contrastCases: ContrastCase[];
}

function readVec(input: unknown, label: string): Vec2 {
  const d = shape(input, ['x', 'y'], [], label + '坐标');
  return {
    x: amount(d.x, -1000, 1000, label + ' x'),
    y: amount(d.y, -1000, 1000, label + ' y'),
  };
}

function readOrientation(input: unknown, label: string): SlotLayout['orientation'] {
  const d = shape(input, ['frontAngle'], ['note'], label + '朝向');
  return {
    frontAngle: amount(d.frontAngle, -360, 360, label + ' frontAngle'),
    note: d.note === undefined ? undefined : text(d.note, label + '朝向说明', 200),
  };
}

export function readLayout(raw: unknown): LayoutConfig {
  const d = shape(raw,
    ['coordinateSystem', 'cases', 'slots', 'stances'],
    ['provenance', 'candidateSets', 'sideDeadZoneDegrees', 'viewConeDegrees'], '展柜布局');

  const cs = shape(d.coordinateSystem,
    ['axis', 'angleZero', 'positiveRotation', 'rightOfFacing'], [], '坐标系');
  const coordinateSystem = {
    axis: text(cs.axis, '坐标系轴', 120),
    angleZero: text(cs.angleZero, '角度零点', 120),
    positiveRotation: text(cs.positiveRotation, '正旋转方向', 120),
    rightOfFacing: text(cs.rightOfFacing, '右方公式', 120),
  };

  const cases = unique(entries(d.cases, '展柜', 1, 40, item => {
    const c = shape(item, ['id', 'label', 'center'], ['length', 'depth', 'frontAngle'], '展柜');
    return {
      id: key(c.id, '展柜编号'),
      label: text(c.label, '展柜名', 120),
      center: readVec(c.center, '展柜中心'),
      length: c.length === undefined ? undefined : amount(c.length, 0.1, 100, '展柜长度'),
      depth: c.depth === undefined ? undefined : amount(c.depth, 0.1, 100, '展柜深度'),
      frontAngle: c.frontAngle === undefined ? undefined : amount(c.frontAngle, -360, 360, '展柜朝向'),
    };
  }), c => c.id, '展柜编号');
  const caseIds = new Set(cases.map(c => c.id));

  const slots = unique(entries(d.slots, '展品位置', 1, 400, item => {
    const s = shape(item, ['id', 'caseId', 'workId', 'label', 'position', 'orientation'], [], '展品位置');
    const caseId = key(s.caseId, '展品所属展柜');
    if (!caseIds.has(caseId)) throw new Error('展品位置引用了未知展柜：' + caseId);
    return {
      id: key(s.id, '展品位置编号'),
      caseId,
      workId: key(s.workId, '展品作品编号'),
      label: text(s.label, '展品位置说明', 200),
      position: readVec(s.position, '展品位置坐标'),
      orientation: readOrientation(s.orientation, '展品' + s.id),
    };
  }), s => s.id, '展品位置编号');

  const stances = unique(entries(d.stances, '站位', 1, 400, item => {
    const s = shape(item, ['id', 'label', 'position', 'facingAngle'], ['caseId', 'side', 'note'], '站位');
    const caseId = s.caseId === undefined ? undefined : key(s.caseId, '站位所属展柜');
    if (caseId && !caseIds.has(caseId)) throw new Error('站位引用了未知展柜：' + caseId);
    return {
      id: key(s.id, '站位编号'),
      label: text(s.label, '站位说明', 200),
      position: readVec(s.position, '站位坐标'),
      facingAngle: amount(s.facingAngle, -360, 360, '站位朝向角'),
      caseId,
      side: s.side === undefined ? undefined : oneOf(s.side, ['south', 'north', 'east', 'west'], '站位侧'),
      note: s.note === undefined ? undefined : text(s.note, '站位备注', 200),
    };
  }), s => s.id, '站位编号');
  const stanceIds = new Set(stances.map(s => s.id));

  const candidateSets = unique(entries(d.candidateSets ?? [], '候选站位集', 0, 40, item => {
    const c = shape(item, ['id', 'label', 'stanceIds'], ['note'], '候选站位集');
    const ids = unique(entries(c.stanceIds, '候选站位', 1, 40, value => key(value, '候选站位编号')),
      value => value, '候选站位');
    for (const id of ids) if (!stanceIds.has(id)) throw new Error('候选站位集引用了未知站位：' + id);
    return {
      id: key(c.id, '候选站位集编号'),
      label: text(c.label, '候选集说明', 200),
      stanceIds: ids,
      note: c.note === undefined ? undefined : text(c.note, '候选集备注', 200),
    };
  }), c => c.id, '候选站位集编号');

  const provenance = d.provenance === undefined ? undefined : (() => {
    const p = shape(d.provenance, ['providedBy', 'status'], ['note'], '布局来源');
    return {
      providedBy: text(p.providedBy, '提供方', 120),
      status: text(p.status, '提供状态', 120),
      note: p.note === undefined ? undefined : text(p.note, '来源备注', 500),
    };
  })();

  return {
    provenance,
    coordinateSystem,
    sideDeadZoneDegrees: amount(d.sideDeadZoneDegrees ?? 2, 0, 45, '侧向死区'),
    viewConeDegrees: amount(d.viewConeDegrees ?? 170, 90, 180, '视野锥'),
    cases,
    slots,
    stances,
    candidateSets,
  };
}

function readQualification(input: unknown, label: string): Qualification {
  const q = shape(input, ['manuscriptStatus', 'required', 'releaseEligible'],
    ['reviewer', 'note', 'catalogueRefs'], label + '资格');
  const catalogueRefs = entries(q.catalogueRefs ?? [], label + '展签绑定', 0, 20, item => {
    const r = shape(item, ['language', 'passageIds'], [], label + '展签引用');
    const language = oneOf(r.language, ['zh', 'fr'] as const, '展签语言');
    const passageIds = unique(entries(r.passageIds, '展签段编号', 1, 200,
      value => key(value, '展签段编号')), value => value, '展签段编号');
    return {language, passageIds};
  });
  return {
    manuscriptStatus: oneOf(q.manuscriptStatus, ['active', 'draft', 'archived'] as const, '稿件状态'),
    required: flag(q.required, '必收标记'),
    releaseEligible: flag(q.releaseEligible, '出刊资格'),
    reviewer: q.reviewer === undefined ? undefined : text(q.reviewer, '资格登记人', 80),
    note: q.note === undefined ? undefined : text(q.note, '资格备注', 500),
    catalogueRefs,
  };
}

function readStartPoint(input: unknown, layout: LayoutConfig, label: string): StartPointConfig {
  const p = shape(input,
    ['id', 'label', 'manuscriptId', 'translationScriptIds', 'qualification'],
    ['stanceId', 'candidateSetId', 'note'], label + '参观起点');
  const id = key(p.id, '起点编号');
  const hasStance = p.stanceId !== undefined;
  const hasSet = p.candidateSetId !== undefined;
  if (hasStance === hasSet) throw new Error(label + '必须且只能给出 stanceId 或 candidateSetId 之一：' + id);
  if (hasStance && !layout.stances.some(s => s.id === p.stanceId)) {
    throw new Error(label + '引用了未知站位：' + String(p.stanceId));
  }
  if (hasSet && !layout.candidateSets.some(c => c.id === p.candidateSetId)) {
    throw new Error(label + '引用了未知候选站位集：' + String(p.candidateSetId));
  }
  const translationScriptIds = unique(entries(p.translationScriptIds, '译稿编号', 0, 50,
    value => key(value, '译稿编号')), value => value, '译稿编号');
  return {
    id,
    label: text(p.label, '起点名称', 160),
    stanceId: hasStance ? key(p.stanceId, '站位编号') : undefined,
    candidateSetId: hasSet ? key(p.candidateSetId, '候选集编号') : undefined,
    manuscriptId: key(p.manuscriptId, '稿件编号'),
    translationScriptIds,
    qualification: readQualification(p.qualification, label + '「' + id + '」'),
    note: p.note === undefined ? undefined : text(p.note, '起点备注', 500),
  };
}

export function readRoutes(raw: unknown, layout: LayoutConfig): RoutesConfig {
  const d = shape(raw,
    ['version', 'layoutRef', 'startPoints', 'scripts', 'comparisons', 'contrastCases'],
    ['candidateStartPoints'], '空间核对语料配置');
  const version = amount(d.version, 1, Number.MAX_SAFE_INTEGER, '配置版本');
  if (!Number.isSafeInteger(version)) throw new Error('配置版本须为整数');
  const layoutRef = text(d.layoutRef, '布局引用', 200);

  const startPoints = unique(entries(d.startPoints, '参观起点', 1, 20,
    item => readStartPoint(item, layout, '旧配置起点')), p => p.id, '起点编号');
  const candidateStartPoints = unique(entries(d.candidateStartPoints ?? [], '候选起点', 0, 20,
    item => readStartPoint(item, layout, '候选起点')), p => p.id, '候选起点编号');
  const allStartPoints = [...startPoints, ...candidateStartPoints];
  const startPointIds = new Set(allStartPoints.map(p => p.id));

  const scripts = unique(entries(d.scripts, '语料脚本', 1, 200, item => {
    const s = shape(item, ['id', 'language', 'kind', 'segments'],
      ['variant', 'purpose', 'startPoint', 'initialStanceId', 'initialCandidateSetId'], '脚本');
    const id = key(s.id, '脚本编号');
    const language = oneOf(s.language, ['zh', 'fr'] as const, '脚本语言');
    const kind = oneOf(s.kind, ['source', 'translation', 'probe'] as const, '脚本类别');
    if (s.startPoint !== undefined && !startPointIds.has(key(s.startPoint, '脚本起点引用'))) {
      throw new Error('脚本 ' + id + ' 引用了未知起点：' + String(s.startPoint));
    }
    if (s.initialStanceId !== undefined &&
        !layout.stances.some(st => st.id === s.initialStanceId)) {
      throw new Error('脚本 ' + id + ' 引用了未知初始站位');
    }
    if (s.initialCandidateSetId !== undefined &&
        !layout.candidateSets.some(c => c.id === s.initialCandidateSetId)) {
      throw new Error('脚本 ' + id + ' 引用了未知候选站位集');
    }
    if (s.initialStanceId !== undefined && s.initialCandidateSetId !== undefined) {
      throw new Error('脚本 ' + id + ' 不能同时指定初始站位与候选集');
    }
    const segments = unique(entries(s.segments, '脚本分段', 1, 400, seg => {
      const g = shape(seg, ['id', 'text'], [], '脚本分段');
      return {id: key(g.id, '分段编号'), text: text(g.text, '分段原文', 6000)};
    }), seg => seg.id, '脚本分段编号');
    return {
      id, language, kind, segments,
      variant: s.variant === undefined ? undefined : text(s.variant, '译稿版本', 120),
      purpose: s.purpose === undefined ? undefined : text(s.purpose, '脚本用途', 200),
      startPoint: s.startPoint === undefined ? undefined : key(s.startPoint, '脚本起点引用'),
      initialStanceId: s.initialStanceId === undefined ? undefined : key(s.initialStanceId, '初始站位'),
      initialCandidateSetId: s.initialCandidateSetId === undefined ? undefined
        : key(s.initialCandidateSetId, '候选站位集'),
    } satisfies ScriptInput;
  }), s => s.id, '脚本编号');
  const scriptMap = new Map(scripts.map(s => [s.id, s]));

  for (const p of allStartPoints) {
    if (!scriptMap.has(p.manuscriptId)) throw new Error('起点 ' + p.id + ' 引用了未知稿件：' + p.manuscriptId);
    for (const id of p.translationScriptIds) {
      if (!scriptMap.has(id)) throw new Error('起点 ' + p.id + ' 引用了未知译稿：' + id);
    }
  }

  const comparisons = unique(entries(d.comparisons, '译文对照', 0, 100, item => {
    const c = shape(item, ['id', 'label', 'zhScript', 'frScript', 'groups'], ['stanceId'], '对照');
    const id = key(c.id, '对照编号');
    const zhScript = key(c.zhScript, '中文脚本');
    const frScript = key(c.frScript, '法文脚本');
    if (!scriptMap.has(zhScript)) throw new Error('对照 ' + id + ' 引用了未知中文脚本');
    if (!scriptMap.has(frScript)) throw new Error('对照 ' + id + ' 引用了未知法文脚本');
    if (scriptMap.get(zhScript)!.language !== 'zh') throw new Error('对照 ' + id + ' 的中文脚本语言不符');
    if (scriptMap.get(frScript)!.language !== 'fr') throw new Error('对照 ' + id + ' 的法文脚本语言不符');
    if (c.stanceId !== undefined && !layout.stances.some(s => s.id === c.stanceId)) {
      throw new Error('对照 ' + id + ' 引用了未知站位');
    }
    const groups = entries(c.groups, '跨段配对组', 0, 100, g => {
      const gr = shape(g, ['zh', 'fr'], ['id', 'note'], '配对组');
      const zh = unique(entries(gr.zh, '中文段', 1, 10, value => key(value, '中文段编号')), v => v, '中文段');
      const fr = unique(entries(gr.fr, '法文段', 1, 10, value => key(value, '法文段编号')), v => v, '法文段');
      const zhIds = new Set(scriptMap.get(zhScript)!.segments.map(s => s.id));
      const frIds = new Set(scriptMap.get(frScript)!.segments.map(s => s.id));
      for (const sid of zh) if (!zhIds.has(sid)) throw new Error('配对组引用了脚本 ' + zhScript + ' 中不存在的段：' + sid);
      for (const sid of fr) if (!frIds.has(sid)) throw new Error('配对组引用了脚本 ' + frScript + ' 中不存在的段：' + sid);
      return {
        id: gr.id === undefined ? undefined : key(gr.id, '配对组编号'),
        zh, fr,
        note: gr.note === undefined ? undefined : text(gr.note, '配对组说明', 300),
      } satisfies AlignmentGroup;
    });
    return {
      id,
      label: text(c.label, '对照名称', 200),
      zhScript, frScript,
      stanceId: c.stanceId === undefined ? undefined : key(c.stanceId, '对照站位'),
      groups,
    } satisfies Comparison;
  }), c => c.id, '对照编号');

  const contrastCases = unique(entries(d.contrastCases, '对照实验', 1, 100, item => {
    const c = shape(item, ['id', 'axis', 'description'],
      ['scriptId', 'segmentId', 'stanceIds', 'anchorWorkId', 'baselineScriptId',
        'baselineSegmentId', 'baselineStanceId', 'comparisonId'], '对照实验');
    const id = key(c.id, '实验编号');
    const axis = oneOf(c.axis, ['opposite-orientation', 'artwork-self', 'cross-segment-turn'] as const, '对照轴');
    const stanceIds = c.stanceIds === undefined ? undefined
      : unique(entries(c.stanceIds, '实验站位', 1, 20, value => key(value, '站位编号')), v => v, '实验站位');
    if (stanceIds) for (const sid of stanceIds) {
      if (!layout.stances.some(s => s.id === sid)) throw new Error('实验 ' + id + ' 引用了未知站位：' + sid);
    }
    const checkSegment = (scriptId: unknown, segmentId: unknown, label: string) => {
      if (scriptId === undefined && segmentId === undefined) return;
      const sid = key(scriptId, label + '脚本');
      const segId = key(segmentId, label + '分段');
      const script = scriptMap.get(sid);
      if (!script) throw new Error('实验 ' + id + ' 引用了未知脚本：' + sid);
      if (!script.segments.some(s => s.id === segId)) {
        throw new Error('实验 ' + id + ' 引用了脚本 ' + sid + ' 中未知分段：' + segId);
      }
    };
    checkSegment(c.scriptId, c.segmentId, '主');
    checkSegment(c.baselineScriptId, c.baselineSegmentId, '基线');
    if (c.baselineStanceId !== undefined &&
        !layout.stances.some(s => s.id === c.baselineStanceId)) {
      throw new Error('实验 ' + id + ' 引用了未知基线站位');
    }
    const comparisonId = c.comparisonId === undefined ? undefined : key(c.comparisonId, '关联对照');
    if (comparisonId && !comparisons.some(x => x.id === comparisonId)) {
      throw new Error('实验 ' + id + ' 引用了未知对照：' + comparisonId);
    }
    return {
      id, axis,
      description: text(c.description, '实验说明', 500),
      scriptId: c.scriptId === undefined ? undefined : key(c.scriptId, '主脚本'),
      segmentId: c.segmentId === undefined ? undefined : key(c.segmentId, '主分段'),
      stanceIds,
      anchorWorkId: c.anchorWorkId === undefined ? undefined : key(c.anchorWorkId, '锚点作品'),
      baselineScriptId: c.baselineScriptId === undefined ? undefined : key(c.baselineScriptId, '基线脚本'),
      baselineSegmentId: c.baselineSegmentId === undefined ? undefined : key(c.baselineSegmentId, '基线分段'),
      baselineStanceId: c.baselineStanceId === undefined ? undefined : key(c.baselineStanceId, '基线站位'),
      comparisonId,
    } satisfies ContrastCase;
  }), c => c.id, '对照实验编号');

  return {version, layoutRef, startPoints, candidateStartPoints, scripts, comparisons, contrastCases};
}
