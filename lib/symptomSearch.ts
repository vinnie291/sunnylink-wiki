export interface SymptomSearchExample {
  query: string;
  expectedKey: string;
}

export const SYMPTOM_SEARCH_EXAMPLES: SymptomSearchExample[] = [
  { query: 'car hugs left or right lane', expectedKey: 'AdjustCameraOffset' },
  { query: 'keep steering when braking', expectedKey: 'MadsEnabled' },
  { query: 'slow down for curves', expectedKey: 'VisionBasedTurnSpeedControl' },
  { query: 'match speed limit signs', expectedKey: 'SpeedLimitAssistMode' },
  { query: 'stop at red lights', expectedKey: 'ExperimentalMode' },
  { query: 'smoother low-speed turns', expectedKey: 'LaneTurnDesire' },
];

const SETTING_SYMPTOM_KEYWORDS: Record<string, string[]> = {
  AdjustCameraOffset: [
    'car hugs left or right lane',
    'car drives too far left or right',
    'lane hugging',
    'hugs left',
    'hugs right',
    'off center in lane',
    'drifting to one side of lane',
  ],
  ResetCalibration: [
    'car hugs left or right lane',
    'remounted device',
    'crooked mount',
    'recalibrate camera pitch yaw',
  ],
  MadsEnabled: [
    'keep steering when braking',
    'steering stays on when gas or brake pressed',
    'always on lane centering',
    'decouple steering from cruise',
  ],
  VisionBasedTurnSpeedControl: [
    'slow down for curves',
    'too fast on corners',
    'curve speed control',
    'winding roads',
  ],
  SpeedLimitAssistMode: [
    'match speed limit signs',
    'adjust speed to road signs',
    'speed trap',
    'posted speed limit',
  ],
  ExperimentalMode: [
    'stop at red lights',
    'stop signs',
    'city traffic lights',
    'end to end braking',
  ],
  LaneTurnDesire: [
    'smoother low-speed turns',
    'sharp turns with blinker',
    'intersection turns',
  ],
  NeuralNetworkLateralControl: [
    'steering ping pong',
    'steering smoothness',
    'better lateral torque',
    'banked highway curves',
  ],
  DynamicExperimentalControl: [
    'switch between chill and experimental',
    'legacy dec removed',
  ],
};

export function getSymptomKeywordsForSetting(key: string): string {
  return (SETTING_SYMPTOM_KEYWORDS[key] ?? []).join(' · ');
}
