
import {hash} from '../contract/canonical.js';
import type {Catalogue} from '../contract/model.js';
import {extractAllScripts, type ExtractedScript} from './extract.js';
import {
  bearing, normalizeAngle, oppositeStance, relationsInFrame, selectDirection,
  type SlotRelation,
} from './geometry.js';
import type {
  AlignmentGroup, ContrastCase, DirectionCue, Frame, LayoutConfig,
  NameMention, RouteAction, RoutesConfig, SlotLayout, StartPointConfig, Stance, Vec2,
} from './model.js';
import type {
  ComparisonReport, ContrastReport, CueResolution, Endpoint, Finding, ScriptReport,
  SlotRelationView, SpatialReport, StartPointReport,
} from './spatial-report-types.js';

function snapshotOf(stance: Stance): {stanceId: string; position: Vec2; facingAngle: number} {
  return {stanceId: stance.id, position: {...stance.position}, facingAngle: stance.facingAngle};
}

function relationView(r: SlotRelation): SlotRelationView {
  return {
    slotId: r.slot.id, workId: r.workId, label: r.slot.label,
    phi: Number(r.phi.toFixed(3)), forward: Number(r.forward.toFixed(3)),
    right: Number(r.right.toFixed(3)), distance: Number(r.distance.toFixed(3)),
    sector: r.sector, matches: r.matches, matchReason: r.matchReason,
  };
}

function endpointFromSelection(
  cue: DirectionCue,
  selection: ReturnType<typeof selectDirection>,
  frameState: {stanceId: string | null; facingAngle: number},
  frameType: Frame['type'],
  anchorId?: string,
): Endpoint | null {
  const chosen = selection.chosen;
  if (!chosen) return null;
  return {
    slotId: chosen.slot.id,
    workId: chosen.workId,
    label: chosen.slot.label,
    stanceId: frameType === 'viewer' ? frameState.stanceId : null,
    facingAngle: Number(frameState.facingAngle.toFixed(3)),
    frameType,
    ...(anchorId ? {anchorId} : {}),
    viaSegmentId: cue.segmentId,
    viaCueId: cue.id,
    quote: cue.quote,
    direction: cue.direction,
    sector: chosen.sector,
    phi: Number(chosen.phi.toFixed(3)),
  };
}

const PRONOUN_POSSESSORS = new Set(['它', '她', '他', '其', 'sa', 'son', 'ses', 'leur', 'leurs']);

function isPronounPossessor(frame: Frame): boolean {
  return !!frame.possessorQuote && PRONOUN_POSSESSORS.has(frame.possessorQuote.trim().toLowerCase());
}

/** 解析方位说法的参照锚点（作品/展柜），返回可能的锚点槽位；多个则为候选关系。 */
function workAnchorSlots(
  cue: DirectionCue,
  layout: LayoutConfig,
  extracted: ExtractedScript | undefined,
  anchorWorkOverride?: string,
): SlotLayout[] {
  if (anchorWorkOverride) {
    const slot = layout.slots.filter(s => s.workId === anchorWorkOverride);
    if (slot.length) return slot;
  }
  const byCandidates = (ids: readonly string[] | undefined): SlotLayout[] =>
    layout.slots.filter(s => ids?.includes(s.workId));
  if (cue.frame.anchorWorkId) return byCandidates([cue.frame.anchorWorkId]);
  if (cue.frame.possessorCandidates?.length) {
    const slots = byCandidates(cue.frame.possessorCandidates);
    if (slots.length) return slots;
  }
  if (isPronounPossessor(cue.frame) && extracted) {
    const cueIndex = extracted.segments.findIndex(s => s.input.id === cue.segmentId);
    const priorMentions: NameMention[] = extracted.segments
      .slice(0, Math.max(0, cueIndex))
      .flatMap(s => s.mentions);
    for (let i = priorMentions.length - 1; i >= 0; i--) {
      const slots = byCandidates(priorMentions[i].candidates);
      if (slots.length) return slots;
    }
  }
  return layout.slots;
}

/**
 * 对一条方位说法按其参照系求解。观众参照系使用当前动作后视角状态；
 * 作品参照系使用锚点作品的 orientation.frontAngle。
 */
export function resolveCue(
  cue: DirectionCue,
  layout: LayoutConfig,
  state: {stanceId: string | null; position: Vec2; facingAngle: number},
  ctx: {extracted?: ExtractedScript; anchorWorkId?: string} = {},
): CueResolution {
  const base = {
    cueId: cue.id, segmentId: cue.segmentId, quote: cue.quote,
    direction: cue.direction, language: cue.language, frameType: cue.frame.type,
    state: {stanceId: state.stanceId, position: {...state.position}, facingAngle: state.facingAngle},
    ...(cue.targetName ? {targetName: cue.targetName} : {}),
  };

  if (cue.frame.type === 'viewer') {
    const relations = relationsInFrame(layout, state.position, state.facingAngle, layout.slots);
    const selection = selectDirection(relations, cue.direction, layout.sideDeadZoneDegrees, layout.viewConeDegrees);
    const chosen = endpointFromSelection(cue, selection, state, 'viewer');
    const nameConsistency = cue.targetName?.candidates.length
      ? (chosen ? cue.targetName.candidates.includes(chosen.workId) : null)
      : null;
    return {
      ...base,
      status: chosen ? 'resolved' : 'undetermined',
      ...(chosen ? {} : {reason: '当前视角的方向窗口内没有登记展品'}),
      relations: selection.matches.map(relationView),
      chosen,
      ...(nameConsistency !== null ? {nameConsistency} : {}),
    };
  }

  if (cue.frame.type === 'work') {
    const anchors = workAnchorSlots(cue, layout, ctx.extracted, ctx.anchorWorkId);
    if (anchors.length === 1) {
      const anchor = anchors[0];
      const frameState = {stanceId: null, position: {...anchor.position}, facingAngle: anchor.orientation.frontAngle};
      const relations = relationsInFrame(layout, anchor.position, anchor.orientation.frontAngle, layout.slots);
      const selection = selectDirection(relations, cue.direction, layout.sideDeadZoneDegrees, layout.viewConeDegrees);
      const chosen = endpointFromSelection(cue, selection, frameState, 'work', anchor.workId);
      const nameConsistency = cue.targetName?.candidates.length
        ? (chosen ? cue.targetName.candidates.includes(chosen.workId) : null)
        : null;
      return {
        ...base,
        status: chosen ? 'resolved' : 'undetermined',
        anchorId: anchor.workId,
        ...(chosen ? {} : {reason: `以作品 ${anchor.workId} 自身朝向解释时方向窗口内没有展品`}),
        relations: selection.matches.map(relationView),
        chosen,
        ...(nameConsistency !== null ? {nameConsistency} : {}),
      };
    }
    return {
      ...base,
      status: 'undetermined',
      reason: '作品参照的锚点不唯一或未明确，列出所有仍可能成立的关系，不采用默认朝向',
      anchorAlternatives: anchors.map(anchor => {
        const relations = relationsInFrame(layout, anchor.position, anchor.orientation.frontAngle, layout.slots);
        const selection = selectDirection(relations, cue.direction, layout.sideDeadZoneDegrees, layout.viewConeDegrees);
        return {
          anchorKind: 'work' as const,
          anchorId: anchor.workId,
          anchorLabel: anchor.label,
          frameFacing: anchor.orientation.frontAngle,
          relations: selection.matches.map(relationView),
          chosen: endpointFromSelection(cue, selection,
            {stanceId: null, facingAngle: anchor.orientation.frontAngle}, 'work', anchor.workId),
        };
      }),
    };
  }

  if (cue.frame.type === 'case') {
    const caseId = cue.frame.anchorCaseId ?? layout.cases[0]?.id;
    const c = layout.cases.find(item => item.id === caseId);
    if (c && c.frontAngle !== undefined) {
      const frameState = {stanceId: null, position: {...c.center}, facingAngle: c.frontAngle};
      const relations = relationsInFrame(layout, c.center, c.frontAngle, layout.slots);
      const selection = selectDirection(relations, cue.direction, layout.sideDeadZoneDegrees, layout.viewConeDegrees);
      return {
        ...base, status: selection.chosen ? 'resolved' : 'undetermined', anchorId: c.id,
        relations: selection.matches.map(relationView),
        chosen: endpointFromSelection(cue, selection, frameState, 'case', c.id),
      };
    }
  }

  return {...base, status: 'undetermined', reason: '参照系无法从原句与配置中确定'};
}

function applyAction(action: RouteAction, state: {stanceId: string | null; position: Vec2; facingAngle: number},
  layout: LayoutConfig): string {
  switch (action.action) {
    case 'turn-about':
    case 'turn-right':
    case 'turn-left': {
      const delta = action.angleDelta ?? (action.action === 'turn-about' ? 180
        : action.action === 'turn-right' ? -90 : 90);
      const before = state.facingAngle;
      state.facingAngle = normalizeAngle(state.facingAngle + delta);
      return `动作「${action.quote}」朝向 ${before.toFixed(0)}° → ${state.facingAngle.toFixed(0)}°`;
    }
    case 'align-case': {
      const caseId = action.targetCaseId ?? (layout.cases.length === 1 ? layout.cases[0].id : undefined);
      const target = layout.cases.find(c => c.id === caseId)
        ?? [...layout.cases].sort((a, b) =>
          Math.hypot(a.center.x - state.position.x, a.center.y - state.position.y)
          - Math.hypot(b.center.x - state.position.x, b.center.y - state.position.y))[0];
      if (target) {
        state.facingAngle = bearing(state.position, target.center);
        return `动作「${action.quote}」对齐展柜 ${target.id}，朝向 ${state.facingAngle.toFixed(0)}°`;
      }
      return `动作「${action.quote}」未找到展柜`;
    }
    case 'move-around': {
      const target = oppositeStance(layout, state.stanceId, state.position, action.targetCaseId);
      if (target) {
        state.stanceId = target.id;
        state.position = {...target.position};
        state.facingAngle = target.facingAngle;
        return `动作「${action.quote}」移动到对跖站位 ${target.id}（${target.label}），朝向 ${target.facingAngle.toFixed(0)}°`;
      }
      return `动作「${action.quote}」未找到登记的对面站位`;
    }
  }
}

function runScript(extracted: ExtractedScript, layout: LayoutConfig, initial: Stance): ScriptReport['runs'][number] {
  const state = snapshotOf(initial);
  const trace: ScriptReport['runs'][number]['trace'] = [];
  const resolutions: CueResolution[] = [];
  let order = 0;
  for (const segment of extracted.segments) {
    for (const event of segment.events) {
      order += 1;
      if (event.kind === 'action') {
        const detail = applyAction(event, state, layout);
        trace.push({order, segmentId: segment.input.id, eventId: event.id, kind: 'action',
          quote: event.quote, detail, stateAfter: {...state, position: {...state.position}}});
      } else {
        const resolution = resolveCue(event, layout, state, {extracted});
        resolutions.push(resolution);
        trace.push({order, segmentId: segment.input.id, eventId: event.id, kind: 'cue',
          quote: event.quote,
          detail: resolution.status === 'resolved' && resolution.chosen
            ? `按${resolution.frameType === 'viewer' ? '当前视角' : '作品自身参照'}解释 → ${resolution.chosen.slotId}（${resolution.chosen.workId}，${resolution.chosen.sector}，phi=${resolution.chosen.phi.toFixed(1)}°）`
            : `参照不足：${resolution.reason ?? '未确定'}`,
          stateAfter: {...state, position: {...state.position}}, resolution});
      }
    }
  }

  const last = resolutions[resolutions.length - 1];
  let endpoint: Endpoint | null = null;
  const candidateEndpoints: Endpoint[] = [];
  let status: 'complete' | 'undetermined' = 'complete';
  if (last && last.status === 'undetermined') {
    status = 'undetermined';
    for (const alt of last.anchorAlternatives ?? []) if (alt.chosen) candidateEndpoints.push(alt.chosen);
  } else if (last?.chosen) {
    endpoint = last.chosen ?? null;
  } else {
    for (let i = resolutions.length - 1; i >= 0; i--) {
      if (resolutions[i].chosen) { endpoint = resolutions[i].chosen ?? null; break; }
    }
  }

  return {
    scriptId: extracted.input.id,
    initialStanceId: initial.id,
    initialState: snapshotOf(initial),
    trace,
    resolutions,
    endpoint,
    candidateEndpoints,
    status,
  };
}

function allStartPoints(routes: RoutesConfig): StartPointConfig[] {
  return [...routes.startPoints, ...routes.candidateStartPoints];
}

function resolveInitialStances(
  scriptId: string,
  routes: RoutesConfig,
  layout: LayoutConfig,
): Stance[] {
  const script = routes.scripts.find(s => s.id === scriptId);
  if (!script) throw new Error('未知脚本：' + scriptId);
  if (script.initialStanceId) {
    const stance = layout.stances.find(s => s.id === script.initialStanceId);
    if (!stance) throw new Error('脚本 ' + scriptId + ' 的初始站位不存在');
    return [stance];
  }
  if (script.initialCandidateSetId) {
    const set = layout.candidateSets.find(c => c.id === script.initialCandidateSetId);
    if (!set) throw new Error('脚本 ' + scriptId + ' 的候选集不存在');
    return set.stanceIds.map(id => {
      const stance = layout.stances.find(s => s.id === id);
      if (!stance) throw new Error('候选集引用未知站位：' + id);
      return stance;
    });
  }
  const owner = allStartPoints(routes).find(p =>
    p.manuscriptId === scriptId || p.translationScriptIds.includes(scriptId) || p.id === script.startPoint);
  if (script.startPoint) {
    const byRef = allStartPoints(routes).find(p => p.id === script.startPoint);
    if (byRef) return startPointStances(byRef, layout);
  }
  if (owner) return startPointStances(owner, layout);
  throw new Error(`脚本 ${scriptId} 没有绑定明确站位或候选站位集，不能模拟`);
}

function startPointStances(p: StartPointConfig, layout: LayoutConfig): Stance[] {
  if (p.stanceId) {
    const stance = layout.stances.find(s => s.id === p.stanceId);
    if (!stance) throw new Error('起点 ' + p.id + ' 站位不存在');
    return [stance];
  }
  const set = layout.candidateSets.find(c => c.id === p.candidateSetId);
  if (!set) throw new Error('起点 ' + p.id + ' 候选集不存在');
  return set.stanceIds.map(id => {
    const stance = layout.stances.find(s => s.id === id);
    if (!stance) throw new Error('候选集引用未知站位：' + id);
    return stance;
  });
}

function endpointWorkIds(run: ScriptReport['runs'][number]): string[] {
  if (run.status === 'undetermined') return run.candidateEndpoints.map(e => e.workId).sort();
  return run.endpoint ? [run.endpoint.workId] : [];
}

function groupCourse(ext: ExtractedScript, group: AlignmentGroup): ComparisonReport['groups'][number]['course'] {
  return ext.segments
    .filter(s => group.zh.includes(s.input.id) || group.fr.includes(s.input.id))
    .map(s => ({
      language: ext.input.language,
      segmentId: s.input.id,
      events: s.events.map(e => ({
        kind: e.kind,
        quote: e.quote,
        detail: e.kind === 'action'
          ? (e.action === 'turn-about' ? `转身 ${e.angleDelta ?? 180}°`
            : e.action === 'turn-right' ? '向右转 90°'
            : e.action === 'turn-left' ? '向左转 90°'
            : e.action === 'align-case' ? '面向展柜' : '绕到对面')
          : `${e.direction}（${e.frame.type === 'viewer' ? '观众参照' : '作品/所属参照'}）`,
      })),
    }));
}

export function evaluateSpatial(
  layout: LayoutConfig,
  routes: RoutesConfig,
  catalogue?: Catalogue,
): SpatialReport {
  const inputHash = hash({layout, routes, catalogue: catalogue ?? null});
  const extracted = extractAllScripts(routes.scripts, catalogue?.entities);
  const runCache = new Map<string, ScriptReport['runs']>();

  const runsFor = (scriptId: string): ScriptReport['runs'] => {
    const cached = runCache.get(scriptId);
    if (cached) return cached;
    const ext = extracted.get(scriptId);
    if (!ext) throw new Error('缺少已提取脚本：' + scriptId);
    const runs = resolveInitialStances(scriptId, routes, layout).map(initial => runScript(ext, layout, initial));
    runCache.set(scriptId, runs);
    return runs;
  };

  // ---------- 脚本提取与模拟报告 ----------
  const scriptReports: ScriptReport[] = routes.scripts.map(script => {
    const ext = extracted.get(script.id)!;
    const runs = runsFor(script.id);
    return {
      id: script.id,
      language: script.language,
      kind: script.kind,
      ...(script.variant ? {variant: script.variant} : {}),
      ...(script.purpose ? {purpose: script.purpose} : {}),
      ...(script.startPoint ? {startPoint: script.startPoint} : {}),
      segments: ext.segments.map(s => ({
        id: s.input.id,
        text: s.input.text,
        mentions: s.mentions,
        cues: s.events.filter((e): e is DirectionCue => e.kind === 'direction').map(c => ({
          id: c.id, direction: c.direction, lexeme: c.lexeme, quote: c.quote,
          start: c.start, end: c.end, frame: c.frame,
          ...(c.targetName ? {targetName: c.targetName} : {}),
        })),
        actions: s.events.filter((e): e is RouteAction => e.kind === 'action').map(a => ({
          id: a.id, action: a.action, quote: a.quote, start: a.start, end: a.end,
          ...(a.angleDelta !== undefined ? {angleDelta: a.angleDelta} : {}),
        })),
      })),
      runs,
    };
  });

  // ---------- 起点：保留稿件与资格 ----------
  const startPointReports: StartPointReport[] = allStartPoints(routes).map(p => {
    const stanceInfo = p.stanceId
      ? {type: 'pinned' as const, stanceId: p.stanceId}
      : {type: 'candidates' as const, candidateSetId: p.candidateSetId!,
         stanceIds: layout.candidateSets.find(c => c.id === p.candidateSetId)!.stanceIds};
    const catalogueCheck = catalogue
      ? p.qualification.catalogueRefs.flatMap(ref => ref.passageIds.map(id => {
          const passage = catalogue.passages[ref.language].find(x => x.id === id);
          if (!passage) {
            throw new Error(`起点 ${p.id} 的资格绑定引用了现有展签系统中不存在的段：${ref.language}/${id}`);
          }
          return {language: ref.language, id: passage.id, section: passage.section,
            required: passage.required, text: passage.text};
        }))
      : {skipped: true as const};

    const scriptIds = [p.manuscriptId, ...p.translationScriptIds];
    const scripts = scriptIds.map(sid => {
      const script = routes.scripts.find(s => s.id === sid)!;
      const runs = runsFor(sid);
      return {
        scriptId: sid, language: script.language, kind: script.kind,
        ...(script.variant ? {variant: script.variant} : {}),
        runs: runs.map(r => ({
          initialStanceId: r.initialStanceId,
          status: r.status,
          endpointWorkId: r.endpoint?.workId ?? null,
          endpointSlotId: r.endpoint?.slotId ?? null,
          candidateWorkIds: r.candidateEndpoints.map(e => e.workId).sort(),
          ...(r.endpoint ? {endpointQuote: r.endpoint.quote} : {}),
        })),
      };
    });

    const sourceWorks = new Set(scripts.find(s => s.scriptId === p.manuscriptId)!.runs
      .flatMap(r => r.status === 'undetermined' ? r.candidateWorkIds : r.endpointWorkId ? [r.endpointWorkId] : []));
    let verdict: StartPointReport['verdict'] = 'aligned';
    for (const s of scripts.filter(s => s.scriptId !== p.manuscriptId)) {
      for (const r of s.runs) {
        const works = new Set(r.status === 'undetermined' ? r.candidateWorkIds
          : r.endpointWorkId ? [r.endpointWorkId] : []);
        if (r.status === 'undetermined' || (works.size === 0 && sourceWorks.size > 0)) {
          verdict = 'undetermined';
        } else if (![...works].every(w => sourceWorks.has(w)) || works.size !== sourceWorks.size) {
          verdict = 'divergent';
        }
      }
    }
    const sourceRun = runsFor(p.manuscriptId)[0];
    if (sourceRun?.status === 'undetermined') verdict = 'undetermined';
    // 站位本身只给了候选集时，无论每个候选是否都能算出关系，结论都是依据不足：
    // 必须并列保留所有可能终点，不能挑一个默认朝向放行。
    if (p.stanceId === undefined && p.candidateSetId !== undefined) verdict = 'undetermined';

    return {
      id: p.id, label: p.label, kind: routes.startPoints.some(x => x.id === p.id) ? 'preserved' : 'candidate',
      stance: stanceInfo, qualification: p.qualification, catalogueCheck, scripts, verdict,
      endpointWorks: [...sourceWorks].sort(), note: p.note,
    };
  });

  // ---------- 中法对照与跨段动作经过 ----------
  const comparisonReports: ComparisonReport[] = routes.comparisons.map(cmp => {
    const zhRuns = runsFor(cmp.zhScript);
    const frRuns = runsFor(cmp.frScript);
    const primaryZh = cmp.stanceId ? zhRuns.find(r => r.initialStanceId === cmp.stanceId) ?? zhRuns[0] : zhRuns[0];
    const primaryFr = cmp.stanceId ? frRuns.find(r => r.initialStanceId === cmp.stanceId) ?? frRuns[0] : frRuns[0];
    const zhWorks = endpointWorkIds(primaryZh);
    const frWorks = endpointWorkIds(primaryFr);
    const endpointMatch = primaryZh.status === 'complete' && primaryFr.status === 'complete'
      && zhWorks.length === 1 && frWorks.length === 1 && zhWorks[0] === frWorks[0];

    const extZh = extracted.get(cmp.zhScript)!;
    const extFr = extracted.get(cmp.frScript)!;
    const resolutionIndex = new Map<string, CueResolution>();
    for (const run of [...zhRuns, ...frRuns]) for (const r of run.resolutions) resolutionIndex.set(r.cueId, r);

    const groups = cmp.groups.map(g => {
      const course = groupCourse(extZh, g).concat(groupCourse(extFr, g));
      const worksFor = (ext: ExtractedScript, segmentIds: string[]) => {
        const cueIds = ext.segments
          .filter(s => segmentIds.includes(s.input.id))
          .flatMap(s => s.events.filter((e): e is DirectionCue => e.kind === 'direction').map(e => e.id));
        const works = new Set<string>();
        for (const id of cueIds) {
          const r = resolutionIndex.get(id);
          if (r?.chosen) works.add(r.chosen.workId);
          for (const alt of r?.anchorAlternatives ?? []) if (alt.chosen) works.add(alt.chosen.workId);
        }
        return [...works].sort();
      };
      const zhWorksGroup = worksFor(extZh, g.zh);
      const frWorksGroup = worksFor(extFr, g.fr);
      // 只含站位/转身等动作、没有方位报告的配对组不承载终点，视为动作经过一致；
      // 只有一方有方位终点时才是真正的配对不一致。
      const groupHasDestination = zhWorksGroup.length > 0 || frWorksGroup.length > 0;
      const sameDestination = !groupHasDestination
        || (zhWorksGroup.length === 1 && frWorksGroup.length === 1
          && zhWorksGroup[0] === frWorksGroup[0]);
      return {
        ...(g.id ? {id: g.id} : {}),
        zhSegments: g.zh, frSegments: g.fr, course,
        zhWorks: zhWorksGroup, frWorks: frWorksGroup,
        sameDestination,
        ...(g.note ? {note: g.note} : {}),
      };
    });

    return {
      id: cmp.id, label: cmp.label, zhScript: cmp.zhScript, frScript: cmp.frScript,
      initialStanceId: primaryZh.initialStanceId,
      zhEndpoints: primaryZh.endpoint ? [primaryZh.endpoint] : primaryZh.candidateEndpoints,
      frEndpoints: primaryFr.endpoint ? [primaryFr.endpoint] : primaryFr.candidateEndpoints,
      zhStatus: primaryZh.status, frStatus: primaryFr.status,
      endpointMatch,
      ...(endpointMatch ? {} : {
        mismatch: {
          zhWorkId: zhWorks[0] ?? null, frWorkId: frWorks[0] ?? null,
          reason: primaryZh.status !== 'complete' || primaryFr.status !== 'complete'
            ? '一方站位或参照锚点不足，终点只能给候选集合'
            : `中文动作经过终点为 ${zhWorks.join('|') || '无'}，法文译稿终点为 ${frWorks.join('|') || '无'}`,
        },
      }),
      groups,
    };
  });

  // ---------- 三轴对照（同一语料重放） ----------
  const contrastReports = buildContrasts(routes, layout, extracted, runsFor, comparisonReports);

  // ---------- 问题与结论 ----------
  const findings: Finding[] = [];
  for (const cmp of comparisonReports) {
    if (!cmp.endpointMatch) {
      const culpritSegment = cmp.groups
        .flatMap(g => g.frSegments)
        .map(sid => extracted.get(cmp.frScript)!.segments.find(s => s.input.id === sid)!)
        .flatMap(s => s.events.filter((e): e is DirectionCue => e.kind === 'direction'))
        .sort((a, b) => b.end - b.start - (a.end - a.start))[0];
      findings.push({
        id: `SP-FIND-${findings.length + 1}`,
        severity: 'block',
        code: 'translation-changes-destination',
        message: `对照 ${cmp.id}（${cmp.label}）：法文译稿 ${cmp.frScript} 把观众带到了与中文原稿 ${cmp.zhScript} 不同的作品`,
        refs: {
          comparison: cmp.id, zhScript: cmp.zhScript, frScript: cmp.frScript,
          ...(culpritSegment ? {culpritSegmentId: culpritSegment.id.split('#')[0], culpritQuote: culpritSegment.quote} : {}),
          zhWorkId: cmp.mismatch?.zhWorkId ?? null, frWorkId: cmp.mismatch?.frWorkId ?? null,
        },
        evidence: [cmp.mismatch?.reason ?? '终点不一致', ...cmp.groups.map(g =>
          `组 ${g.id ?? g.zhSegments.join('+')}/${g.frSegments.join('+')}：中文→[${g.zhWorks.join(',')}] 法文→[${g.frWorks.join(',')}] ${g.sameDestination ? '一致' : '不一致'}`)],
      });
    }
  }
  for (const sp of startPointReports) {
    if (sp.verdict === 'undetermined') {
      findings.push({
        id: `SP-FIND-${findings.length + 1}`,
        severity: 'block',
        code: 'stance-undetermined',
        message: `起点 ${sp.id}（${sp.label}）没有足够依据确定站位/朝向，只能列出仍可能成立的关系，不能按默认朝向放行`,
        refs: {startPoint: sp.id, endpointWorks: sp.endpointWorks},
        evidence: ['候选站位：' + (sp.stance.type === 'candidates' ? sp.stance.stanceIds.join(', ') : sp.stance.stanceId)],
      });
    }
    if (!sp.qualification.releaseEligible) {
      findings.push({
        id: `SP-FIND-${findings.length + 1}`,
        severity: 'warn',
        code: 'qualification-not-eligible',
        message: `起点 ${sp.id} 配置登记的资格为不可出刊（${sp.qualification.manuscriptStatus}，required=${sp.qualification.required}），按配置原样保留`,
        refs: {startPoint: sp.id, manuscriptStatus: sp.qualification.manuscriptStatus,
          catalogueRefs: sp.qualification.catalogueRefs},
        evidence: [sp.qualification.note ?? '配置未给出资格说明'],
      });
    }
  }
  for (const cr of contrastReports) {
    if (cr.axis === 'cross-segment-turn' && cr.rows.some(r => r.note?.includes('改变'))) {
      findings.push({
        id: `SP-FIND-${findings.length + 1}`,
        severity: 'info',
        code: 'contrast-turn-flips-work',
        message: `跨段转身对照确认：一次转身（或遗漏该动作）会使“右边是《潮纹》”在两件同名作品之间切换`,
        refs: {contrast: cr.id},
        evidence: cr.rows.map(r => `${r.label} → ${r.chosenWorkId ?? '未确定'}（${r.chosenSlotId ?? '-'}）`),
      });
    }
    if (cr.axis === 'artwork-self' && cr.rows.some(r => r.note?.includes('帧翻转') || r.note?.includes('参照系切换'))) {
      findings.push({
        id: `SP-FIND-${findings.length + 1}`,
        severity: 'info',
        code: 'contrast-artwork-frame-flips-work',
        message: `作品自身参照对照确认：把观众“右边”改写成作品“它/sa 右手边”会切换到另一侧同名作品`,
        refs: {contrast: cr.id},
        evidence: cr.rows.map(r => `${r.label} → ${r.chosenWorkId ?? '未确定'}`),
      });
    }
  }

  const blockingComparisons = comparisonReports.filter(c => !c.endpointMatch);
  const blockingStarts = startPointReports.filter(s => s.verdict === 'undetermined');
  const spatialHold = blockingComparisons.length > 0 || blockingStarts.length > 0;
  const qualificationHold = startPointReports.some(s => !s.qualification.releaseEligible);

  const answer = buildAnswer(routes, comparisonReports, extracted);

  const body: Omit<SpatialReport, 'reportHash'> = {
    schema: 'spatial-route-check/v1',
    inputHash,
    layoutRef: routes.layoutRef,
    layoutSummary: {
      cases: layout.cases.map(c => ({id: c.id, label: c.label})),
      slots: layout.slots.map(s => ({id: s.id, caseId: s.caseId, workId: s.workId, label: s.label,
        position: s.position, frontAngle: s.orientation.frontAngle})),
      stances: layout.stances.map(s => ({id: s.id, label: s.label, position: s.position, facingAngle: s.facingAngle})),
      candidateSets: layout.candidateSets.map(c => ({id: c.id, stanceIds: c.stanceIds})),
      coordinateSystem: layout.coordinateSystem,
    },
    extraction: scriptReports,
    startPoints: startPointReports,
    comparisons: comparisonReports,
    contrasts: contrastReports,
    findings,
    answer,
    release: {
      spatialVerdict: spatialHold ? 'hold' : 'ready',
      publicationVerdict: qualificationHold ? 'hold' : 'ready',
      verdict: spatialHold || qualificationHold ? 'hold' : 'ready',
      blocked: [
        ...blockingComparisons.map(c => `comparison:${c.id}`),
        ...blockingStarts.map(s => `start-point:${s.id}`),
        ...(qualificationHold ? startPointReports.filter(s => !s.qualification.releaseEligible)
          .map(s => `qualification:${s.id}`) : []),
      ],
      reasons: [
        ...blockingComparisons.map(c => `对照 ${c.id} 终点作品不一致`),
        ...blockingStarts.map(s => `起点 ${s.id} 站位依据不足`),
        ...(qualificationHold ? ['存在配置登记为不具备出刊资格的起点稿件'] : []),
      ],
    },
  };
  return {...body, reportHash: hash(body)};
}

function buildAnswer(
  routes: RoutesConfig,
  comparisons: ComparisonReport[],
  extracted: Map<string, ExtractedScript>,
): SpatialReport['answer'] {
  const mismatch = comparisons.find(c => !c.endpointMatch && c.groups.some(g => !g.sameDestination));
  if (!mismatch) return null;
  const cmp = mismatch;
  const group = cmp.groups.find(g => g.frSegments.some(frId => {
    const seg = extracted.get(cmp.frScript)!.segments.find(s => s.input.id === frId);
    return seg?.events.some(e => e.kind === 'direction');
  })) ?? cmp.groups[0];
  const culpritSegment = group.frSegments
    .map(id => extracted.get(cmp.frScript)!.segments.find(s => s.input.id === id)!)
    .flatMap(s => s.events.filter((e): e is DirectionCue => e.kind === 'direction').map(c => ({seg: s.input.id, cue: c})))
    .sort((a, b) => b.cue.end - b.cue.start - (a.cue.end - a.cue.start))[0];
  const zhEnd = mismatch.zhEndpoints[0];
  const frEnd = mismatch.frEndpoints[0];
  const droppedTurn = !extracted.get(cmp.frScript)!.segments
    .some(s => s.events.some(e => e.kind === 'action' && e.action === 'turn-about'));
  return {
    question: '同一语料的中法译文核对中，哪条翻译改变了观众最终抵达的作品',
    comparisonId: mismatch.id,
    axis: droppedTurn ? 'cross-segment-turn' : 'frame-switch',
    sourceScriptId: cmp.zhScript,
    sourceSegmentIds: group.zhSegments,
    culpritScriptId: cmp.frScript,
    culpritVariant: routes.scripts.find(s => s.id === cmp.frScript)?.variant ?? null,
    culpritSegmentId: culpritSegment ? `${culpritSegment.seg}#${culpritSegment.cue.id.split('#')[1]}` : null,
    culpritSegmentRawId: culpritSegment?.seg ?? null,
    culpritQuote: culpritSegment?.cue.quote ?? null,
    intendedWorkId: zhEnd?.workId ?? null,
    intendedSlotId: zhEnd?.slotId ?? null,
    translatedWorkId: frEnd?.workId ?? null,
    translatedSlotId: frEnd?.slotId ?? null,
    mechanism: droppedTurn
      ? '中文把“转身”动作分在前一段，后一段才给出“右边是《潮纹》”；核对完整动作经过时，方位必须按转身完成后的视角解释。该法文译稿把指路与作品名合在一段，却漏掉了转身动作，方位回到初始站位视角，因此落到另一侧同名作品。'
      : '法文译稿改变了方位说法的参照系（观众视角 ↔ 作品自身朝向），在同名作品之间切换了终点。',
  };
}

function buildContrasts(
  routes: RoutesConfig,
  layout: LayoutConfig,
  extracted: Map<string, ExtractedScript>,
  runsFor: (id: string) => ScriptReport['runs'],
  comparisonReports: ComparisonReport[],
): ContrastReport[] {
  const stance = (id: string): Stance => {
    const s = layout.stances.find(x => x.id === id);
    if (!s) throw new Error('对照引用未知站位：' + id);
    return s;
  };
  const cueOf = (scriptId: string, segmentId: string): DirectionCue => {
    const seg = extracted.get(scriptId)!.segments.find(s => s.input.id === segmentId);
    const cue = seg?.events.find((e): e is DirectionCue => e.kind === 'direction');
    if (!cue) throw new Error(`对照 ${scriptId}/${segmentId} 未抽取到方位说法`);
    return cue;
  };
  const replayRow = (label: string, cue: DirectionCue, st: Stance | null,
    anchorWorkId?: string, note?: string): ContrastReport['rows'][number] => {
    const state = st ? snapshotOf(st) : {stanceId: null, position: {x: 0, y: 0}, facingAngle: 0};
    const resolution = resolveCue(cue, layout, state, anchorWorkId ? {anchorWorkId} : {});
    const chosen = resolution.chosen ?? resolution.anchorAlternatives?.flatMap(a => a.chosen ? [a.chosen] : [])[0] ?? null;
    return {
      label,
      language: cue.language,
      quote: cue.quote,
      frame: cue.frame.type + (cue.frame.possessorQuote ? `（所属：${cue.frame.possessorQuote}）` : ''),
      stanceId: st?.id ?? null,
      facingAngle: chosen?.facingAngle ?? state.facingAngle,
      ...(anchorWorkId ? {anchorWorkId} : {}),
      phi: chosen?.phi ?? null,
      sector: chosen?.sector ?? null,
      chosenSlotId: chosen?.slotId ?? null,
      chosenWorkId: chosen?.workId ?? null,
      status: resolution.status,
      ...(note ? {note} : {}),
    };
  };

  return routes.contrastCases.map((caseDef: ContrastCase): ContrastReport => {
    if (caseDef.axis === 'opposite-orientation') {
      const stanceIds = caseDef.stanceIds ?? ['st-old', 'st-north'];
      const rows: ContrastReport['rows'] = [];
      const cueRefs: Array<{script: string; segment: string; tag: string}> = [];
      if (caseDef.scriptId && caseDef.segmentId) {
        cueRefs.push({script: caseDef.scriptId, segment: caseDef.segmentId, tag: '中文原句'});
      }
      if (caseDef.baselineScriptId && caseDef.baselineSegmentId) {
        cueRefs.push({script: caseDef.baselineScriptId, segment: caseDef.baselineSegmentId, tag: '法文译稿'});
      }
      for (const ref of cueRefs) {
        const cue = cueOf(ref.script, ref.segment);
        for (const sid of stanceIds) {
          const st = stance(sid);
          rows.push(replayRow(`${ref.tag}「${cue.quote}」@ ${st.id}（${st.label}，朝向 ${st.facingAngle}°）`, cue, st));
        }
      }
      const works = rows.map(r => r.chosenWorkId);
      const uniqueWorks = [...new Set(works)];
      const conclusion = uniqueWorks.length > 1
        ? `同一句「右边是《潮纹》」在相反朝向的两个站位分别抵达不同作品：${uniqueWorks.join(' / ')}（逐行见 rows）——同名与“右边”本身不能确定实际方向，必须绑定站位与朝向。`
        : '相反朝向下终点未发生切换，需要检查布局坐标。';
      return {id: caseDef.id, axis: caseDef.axis, description: caseDef.description, rows, conclusion};
    }

    if (caseDef.axis === 'artwork-self') {
      const rows: ContrastReport['rows'] = [];
      if (caseDef.baselineScriptId && caseDef.baselineSegmentId && caseDef.baselineStanceId) {
        const baseCue = cueOf(caseDef.baselineScriptId, caseDef.baselineSegmentId);
        rows.push(replayRow(`观众参照基线：${caseDef.baselineScriptId}/${caseDef.baselineSegmentId}「${baseCue.quote}」@ ${caseDef.baselineStanceId}`,
          baseCue, stance(caseDef.baselineStanceId), undefined, '观众右方'));
      }
      if (caseDef.scriptId && caseDef.segmentId) {
        const cue = cueOf(caseDef.scriptId, caseDef.segmentId);
        rows.push(replayRow(`作品自身参照：${caseDef.scriptId}/${caseDef.segmentId}「${cue.quote}」锚定 ${caseDef.anchorWorkId ?? '未指定'}`,
          cue, null, caseDef.anchorWorkId, '参照系切换：作品右手边 = 面向作品的观众左手边，终点帧翻转'));
      }
      const conclusion = rows.length >= 2 && new Set(rows.map(r => r.chosenWorkId)).size > 1
        ? '作品自身参照与观众参照给出相反的侧边：把“右边”改写为“它/sa 右手边”会把观众从一件《潮纹》带到另一件《潮纹》。'
        : '作品自身参照对照未产生终点差异。';
      return {id: caseDef.id, axis: caseDef.axis, description: caseDef.description, rows, conclusion};
    }

    // cross-segment-turn：从对照的完整动作经过与“无转身重放”生成
    const cmp = comparisonReports.find(c => c.id === (caseDef.comparisonId ?? caseDef.id));
    const rows: ContrastReport['rows'] = [];
    if (cmp) {
      const zhExt = extracted.get(cmp.zhScript)!;
      const group = cmp.groups[0];
      const zhCue = group.zhSegments
        .map(id => zhExt.segments.find(s => s.input.id === id)!)
        .flatMap(s => s.events.filter((e): e is DirectionCue => e.kind === 'direction'))[0];
      const initialStanceId = cmp.initialStanceId
        ?? routes.scripts.find(s => s.id === cmp.zhScript)?.initialStanceId
        ?? runsFor(cmp.zhScript)[0]?.initialStanceId;
      if (zhCue && initialStanceId) {
        rows.push(replayRow(`不插入转身：中文指路句在初始站位 ${initialStanceId} 直接解释`, zhCue, stance(initialStanceId),
          undefined, '无转身基线'));
      }
      const zhRun = runsFor(cmp.zhScript)[0];
      if (zhRun?.endpoint) {
        rows.push({
          label: `中文跨段完整经过：${cmp.zhScript}（转身在上一段，指路+作品名在下一段）`,
          language: 'zh', quote: zhCue?.quote ?? '', frame: 'viewer（动作后视角）',
          stanceId: zhRun.endpoint.stanceId ?? zhRun.initialStanceId,
          facingAngle: zhRun.endpoint.facingAngle, phi: zhRun.endpoint.phi, sector: zhRun.endpoint.sector,
          chosenSlotId: zhRun.endpoint.slotId, chosenWorkId: zhRun.endpoint.workId,
          status: zhRun.status === 'complete' ? 'resolved' : 'undetermined',
          note: '按动作完成后的视角解释，转身使右侧切换到另一侧',
        });
      }
      for (const frId of [cmp.frScript]) {
        const frRun = runsFor(frId)[0];
        const frExt = extracted.get(frId)!;
        const hasTurn = frExt.segments.some(s => s.events.some(e => e.kind === 'action' && e.action === 'turn-about'));
        if (frRun?.endpoint) {
          rows.push({
            label: `法文译稿 ${frId}（${hasTurn ? '合段内含转身' : '合段但无转身动作'}）`,
            language: 'fr', quote: frRun.endpoint.quote, frame: 'viewer',
            stanceId: frRun.endpoint.stanceId ?? frRun.initialStanceId,
            facingAngle: frRun.endpoint.facingAngle, phi: frRun.endpoint.phi, sector: frRun.endpoint.sector,
            chosenSlotId: frRun.endpoint.slotId, chosenWorkId: frRun.endpoint.workId,
            status: frRun.status === 'complete' ? 'resolved' : 'undetermined',
            note: hasTurn ? '动作与指路在同句，先动作后方位，终点与中文一致' : '遗漏跨段/句内转身，按初始视角解释，改变了最终抵达作品',
          });
        }
      }
      const works = rows.map(r => r.chosenWorkId);
      const conclusion = new Set(works).size > 1
        ? `跨段插入一次转身的对照中终点在 ${[...new Set(works)].join(' / ')} 之间切换；遗漏转身的法文合段稿改变了最终抵达的作品。`
        : '跨段转身对照未产生终点差异。';
      return {id: caseDef.id, axis: caseDef.axis, description: caseDef.description, rows, conclusion};
    }
    return {id: caseDef.id, axis: caseDef.axis, description: caseDef.description, rows,
      conclusion: '未找到关联对照，无法生成跨段转身结果'};
  });
}
