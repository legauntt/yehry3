// Only V9 takes a checkpoint or a range of checkpoints.
export function v9Selection(choice, range) {
  if (range) return { voiceEpochRange: range };
  if (!Number.isInteger(choice) || choice < 10 || choice > 300 || choice % 10) throw new Error('Choose a V9 checkpoint.');
  return { voiceEpoch: choice };
}

// Which Tony voice a request form starts on. A pick made in the voice menu is remembered per browser,
// like Tony's pitch; someone who never touches the menu keeps following the site's default.
const rememberKey = 'yehry3:voice-model-v1';
const versioned = (value) => /^(?:v[1-9]\d*|v9\.1|vdb)$/.test(value || '') ? value : null;
export const usesGeneration = (id) => ['v8', 'v9', 'v9.1'].includes(id);
export const rememberedVoice = () => { try { return versioned(localStorage.getItem(rememberKey)); } catch { return null; } };
export const rememberVoice = (value) => { try { localStorage.setItem(rememberKey, value); } catch { /* The request still carries the choice. */ } };

const epochKey = 'yehry3:voice-epoch-v1';
export const rememberedEpoch = () => { try { return Number(localStorage.getItem(epochKey)) || null; } catch { return null; } };
export const rememberEpoch = (value) => { try { localStorage.setItem(epochKey, String(value)); } catch { /* The request still carries the choice. */ } };
export function startingEpoch({ saved, remembered, epochs, defaultEpoch = 300 }) {
  return [Number(saved), Number(remembered), Number(defaultEpoch), 300, epochs.at(-1)]
    .find(epoch => epochs.includes(epoch));
}

// The old menu saved 9.1 as an epoch in browser storage. An unpinned V9 alone is ambiguous.
export function restoreVoice(voice, epoch) {
  if (voice && voice !== 'v9') return voice;
  if (Number(epoch) === 9.1) return 'v9.1';
  if (Number(epoch) >= 10 && Number(epoch) <= 300 && Number(epoch) % 10 === 0) return 'v9';
  return voice;
}

// The request's own saved voice comes first, then this browser's last pick, then the newest voice on offer.
export function startingVoice({ saved, remembered, models, generationAvailable }) {
  if (versioned(saved)) return saved;
  const offered = (id) => models.some((model) => model.id === id) && (generationAvailable || !usesGeneration(id));
  if (remembered && offered(remembered)) return remembered;
  return ['v9.1', 'v9', 'v8', 'v7'].find(offered) || models[0].id;
}
