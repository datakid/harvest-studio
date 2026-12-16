import { state } from '../store.js';
import { h, icon } from '../dom.js';
import { t } from '../i18n.js';
import { sheet } from '../ui/sheet.js';
import { parseUrls } from '../inputs.js';
import { addFiles, startHarvest } from '../actions/harvest.js';
import { replaceImage } from '../actions/records.js';
import { setCards } from './home.js';

export const studioKit = { state, h, icon, t, sheet, parseUrls, addFiles, startHarvest, replaceImage, setCards };
