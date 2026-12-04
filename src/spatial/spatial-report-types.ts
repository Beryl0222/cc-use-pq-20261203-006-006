
import type {Language} from '../contract/model.js';
import type {
  Comparison, Direction, Frame, LayoutConfig, NameMention, RoutesConfig,
  StartPointConfig, Vec2,
} from './model.js';

export interface Endpoint {
  slotId: string;
  workId: string;
  label: string;
  /** 观众参照系下解释时所在站位；作品参照系下为 null */
  stanceId: string | null;
  facingAngle: number;
  frameType: Frame['type'];
  anchorId?: string;
  viaSegmentId: string;
  viaCueId: string;
  quote: string;
  direction: Direction;
  sector: string;
  phi: number;
}

/** 评估内部沿用的别名 */
export type EndpointLike = Endpoint;

export interface SlotRelationView {
  slotId: string;
  workId: string;
  label: string;
  phi: number;
  forward: number;
  right: number;
  distance: number;
  sector: string;
  matches: boolean;
  matchReason: string;
}

export interface AnchorAlternative {
  anchorKind: 'work' | 'case';
  anchorId: string;
  anchorLabel: string;
  frameFacing: number;
  relations: SlotRelationView[];
  chosen: Endpoint | null;
}

export interface CueResolution {
  cueId: string;
  segmentId: string;
  quote: string;
  direction: Direction;
  language: Language;
  frameType: Frame['type'];
  state: {stanceId: string | null; position: Vec2; facingAngle: number};
  status: 'resolved' | 'undetermined';
  anchorId?: string;
  reason?: string;
  relations?: SlotRelationView[];
  chosen?: Endpoint | null;
  anchorAlternatives?: AnchorAlternative[];
  targetName?: NameMention;
  nameConsistency?: boolean | null;
}

export interface TraceStep {
  order: number;
  segmentId: string;
  eventId: string;
  kind: 'action' | 'cue';
  quote: string;
  detail: string;
  stateAfter: {stanceId: string | null; position: Vec2; facingAngle: number};
  resolution?: CueResolution;
}

export interface ScriptRun {
  scriptId: string;
  initialStanceId: string | null;
  initialState: {stanceId: string | null; position: Vec2; facingAngle: number};
  trace: TraceStep[];
  resolutions: CueResolution[];
  endpoint: Endpoint | null;
  candidateEndpoints: Endpoint[];
  status: 'complete' | 'undetermined';
}

export interface CueReport {
  id: string;
  direction: Direction;
  lexeme: string;
  quote: string;
  start: number;
  end: number;
  frame: Frame;
  targetName?: NameMention;
}

export interface ActionReport {
  id: string;
  action: string;
  quote: string;
  start: number;
  end: number;
  angleDelta?: number;
}

export interface SegmentReport {
  id: string;
  text: string;
  mentions: NameMention[];
  cues: CueReport[];
  actions: ActionReport[];
}

export interface ScriptReport {
  id: string;
  language: Language;
  kind: string;
  variant?: string;
  purpose?: string;
  startPoint?: string;
  segments: SegmentReport[];
  runs: ScriptRun[];
}

export interface StartPointRunSummary {
  initialStanceId: string | null;
  status: 'complete' | 'undetermined';
  endpointWorkId: string | null;
  endpointSlotId: string | null;
  candidateWorkIds: string[];
  endpointQuote?: string;
}

export interface CatalogueCheckEntry {
  language: Language;
  id: string;
  section: string;
  required: boolean;
  text: string;
}

export interface StartPointReport {
  id: string;
  label: string;
  kind: 'preserved' | 'candidate';
  stance:
    | {type: 'pinned'; stanceId: string}
    | {type: 'candidates'; candidateSetId: string; stanceIds: string[]};
  qualification: StartPointConfig['qualification'];
  catalogueCheck: CatalogueCheckEntry[] | {skipped: true};
  scripts: Array<{
    scriptId: string;
    language: Language;
    kind: string;
    variant?: string;
    runs: StartPointRunSummary[];
  }>;
  verdict: 'aligned' | 'divergent' | 'undetermined';
  endpointWorks: string[];
  note?: string;
}

export interface GroupCourseEvent {
  kind: 'action' | 'direction';
  quote: string;
  detail: string;
}

export interface GroupCheck {
  id?: string;
  zhSegments: string[];
  frSegments: string[];
  course: Array<{language: Language; segmentId: string; events: GroupCourseEvent[]}>;
  zhWorks: string[];
  frWorks: string[];
  sameDestination: boolean;
  note?: string;
}

export interface ComparisonMismatch {
  zhWorkId: string | null;
  frWorkId: string | null;
  reason: string;
}

export interface ComparisonReport {
  id: string;
  label: string;
  zhScript: string;
  frScript: string;
  initialStanceId: string | null;
  zhEndpoints: Endpoint[];
  frEndpoints: Endpoint[];
  zhStatus: 'complete' | 'undetermined';
  frStatus: 'complete' | 'undetermined';
  endpointMatch: boolean;
  mismatch?: ComparisonMismatch;
  groups: GroupCheck[];
}

export interface ContrastRow {
  label: string;
  language?: Language;
  quote: string;
  frame: string;
  stanceId?: string | null;
  facingAngle: number;
  anchorWorkId?: string;
  phi?: number | null;
  sector?: string | null;
  chosenSlotId?: string | null;
  chosenWorkId?: string | null;
  status: 'resolved' | 'undetermined';
  note?: string;
}

export interface ContrastReport {
  id: string;
  axis: string;
  description: string;
  rows: ContrastRow[];
  conclusion: string;
}

export interface Finding {
  id: string;
  severity: 'block' | 'warn' | 'info';
  code: string;
  message: string;
  refs: Record<string, unknown>;
  evidence: string[];
}

export interface RouteAnswer {
  question: string;
  comparisonId: string;
  axis: 'cross-segment-turn' | 'frame-switch';
  sourceScriptId: string;
  sourceSegmentIds: string[];
  culpritScriptId: string;
  culpritVariant: string | null;
  culpritSegmentId: string | null;
  culpritSegmentRawId: string | null;
  culpritQuote: string | null;
  intendedWorkId: string | null;
  intendedSlotId: string | null;
  translatedWorkId: string | null;
  translatedSlotId: string | null;
  mechanism: string;
}

export interface SpatialReport {
  schema: 'spatial-route-check/v1';
  reportHash: string;
  inputHash: string;
  layoutRef: string;
  layoutSummary: {
    cases: Array<{id: string; label: string}>;
    slots: Array<{id: string; caseId: string; workId: string; label: string;
      position: Vec2; frontAngle: number}>;
    stances: Array<{id: string; label: string; position: Vec2; facingAngle: number}>;
    candidateSets: Array<{id: string; stanceIds: string[]}>;
    coordinateSystem: LayoutConfig['coordinateSystem'];
  };
  extraction: ScriptReport[];
  startPoints: StartPointReport[];
  comparisons: ComparisonReport[];
  contrasts: ContrastReport[];
  findings: Finding[];
  answer: RouteAnswer | null;
  release: {
    spatialVerdict: 'ready' | 'hold';
    publicationVerdict: 'ready' | 'hold';
    verdict: 'ready' | 'hold';
    blocked: string[];
    reasons: string[];
  };
}

export type {Comparison, RoutesConfig};
