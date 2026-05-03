import { useState, useEffect, useMemo, createContext, useContext, useRef, useId } from 'react';
import {
  Plus, X, Edit3, Trash2, Users, Heart, ChevronDown, ChevronRight,
  Settings as SettingsIcon, Upload, Baby, Utensils, Accessibility, AlertCircle,
  Mail, MailCheck, Save, ArrowRight, RotateCcw, Search, Download,
  MapPin, Gift, Send, Check, TrendingUp, Armchair, Sparkles, Palette,
  CheckSquare, Square, Info, GripVertical, Image as ImageIcon, Camera, Undo2,
  Clock, CalendarDays, Circle, RectangleHorizontal, FileText
} from 'lucide-react';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell, CartesianGrid,
  AreaChart, Area, Legend, ReferenceLine
} from 'recharts';

const STORAGE_KEY = 'wedding-tracker-data-v3';
const OLD_KEYS = ['wedding-tracker-data-v1', 'wedding-tracker-data-v2'];

const PRESET_TAGS = [
  'Bridal party', 'Family', 'College friends', 'High school friends',
  'Work', 'Church', 'Neighbors', 'Out of town', 'Needs hotel', 'VIP',
];

const DEFAULT_MEAL_OPTIONS = [
  { id: 'meal_chicken', name: 'Chicken', color: '#b89968' },
  { id: 'meal_beef', name: 'Beef', color: '#8c5240' },
  { id: 'meal_fish', name: 'Fish', color: '#6b8aa8' },
  { id: 'meal_vegetarian', name: 'Vegetarian', color: '#5a6d57' },
  { id: 'meal_vegan', name: 'Vegan', color: '#7a8a4f' },
  { id: 'meal_kids', name: 'Kids meal', color: '#c8b88a' },
];

// Look up a meal's color from an options list; falls back to neutral sand
const mealColorOf = (mealName, options) => {
  if (!mealName) return '#a89578';
  const match = (options || []).find((o) => o.name === mealName);
  return match?.color || '#a89578';
};

// Build the list of meal names to show in a dropdown.
// Includes the current value even if it's orphaned (meal was renamed/deleted)
// so we don't silently change a guest's selection.
const mealChoicesFor = (options, ...currentValues) => {
  const names = (options || []).map((o) => o.name);
  const set = new Set(names);
  const orphans = [];
  currentValues.forEach((v) => {
    if (v && !set.has(v) && !orphans.includes(v)) orphans.push(v);
  });
  return { active: names, orphans };
};

const DEFAULT_EVENTS = [
  { id: 'evt_main', name: 'Wedding (main)', dateISO: '', primary: true },
];

const WEDDING_PARTY_ROLES = [
  'Maid of Honor', 'Matron of Honor', 'Best Man', 'Bridesmaid', 'Groomsman',
  'Flower Girl', 'Ring Bearer', 'Officiant', 'Reader', 'Usher',
  'Parent of the Couple', 'Grandparent', 'Sibling of the Couple',
];

const DEFAULT_DATA = {
  settings: {
    coupleNames: 'Our Wedding',
    weddingDate: '',
    weddingDateISO: '',
    venue: '',
    rsvpDeadline: '',
    guestGoal: 120,
    costPerGuest: 125,
    budgetGoal: 15000,
    sideALabel: 'Partner A',
    sideBLabel: 'Partner B',
    expectedAttendanceRate: 80,
    accentColor: '#5a6d57',
    sideAColor: '#5a6d57',
    sideBColor: '#b89968',
    mealOptions: [...DEFAULT_MEAL_OPTIONS],
    couplePhoto: null,
    events: [...DEFAULT_EVENTS],
  },
  tiers: [
    { id: 't1', name: 'Wave 1 — Inner Circle', invited: false },
    { id: 't2', name: 'Wave 2 — Family & Close Friends', invited: false },
    { id: 't3', name: 'Wave 3 — Extended Network', invited: false },
  ],
  guests: [],
  households: [],
  savedTags: [...PRESET_TAGS],
  tables: [],
};

const TAG_PALETTE = ['#c8b88a', '#a8b89a', '#c8a890', '#b8a8c8', '#98b8c8', '#c8a8a8', '#9ab5a8', '#d4ba98'];

// Days between a YYYY-MM-DD date and today (positive = future, negative = past)
// Compares dates at midnight in local time to avoid off-by-one issues from timezones.
const daysUntil = (isoDate) => {
  if (!isoDate) return null;
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return null;
  const target = new Date(y, m - 1, d);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const msPerDay = 1000 * 60 * 60 * 24;
  return Math.round((target - today) / msPerDay);
};

// Pretty-format an ISO date as "September 14, 2026"
const formatNiceDate = (isoDate) => {
  if (!isoDate) return '';
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
};

// Compose the display string shown under the couple names.
// Prefers structured date + venue; falls back to legacy free-text field.
const composeDateDisplay = (settings) => {
  if (settings.weddingDateISO) {
    const dateText = formatNiceDate(settings.weddingDateISO);
    const venue = (settings.venue || '').trim();
    return venue ? `${dateText} · ${venue}` : dateText;
  }
  return settings.weddingDate || '';
};
const RSVP_YES = '#5a6d57';
const RSVP_NO = '#b85450';
const RSVP_PENDING = '#c8b88a';

const newId = (prefix = 'id') =>
  `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const blankGuest = (tierId) => ({
  id: '', name: '', tierId,
  rsvp: 'pending', meal: '',
  plusOne: { allowed: false, name: '', rsvp: 'pending', meal: '' },
  kids: [],
  dietary: '', accessibility: '', notes: '',
  email: '', phone: '',
  address: { street: '', city: '', state: '', zip: '' },
  side: '', tags: [],
  invitationStatus: { saveTheDateSent: false, inviteSent: false, thankYouSent: false },
  gift: '', photo: null,
  // New in v3:
  householdId: null,           // guests sharing an address get grouped
  formalSalutation: '',         // e.g. "Mr. and Mrs. John Smith"
  weddingPartyRole: '',         // e.g. "Maid of Honor", "Best Man"
  songRequest: '',              // favorite song to play at reception
  eventInvitations: {},         // { eventId: { invited: bool, rsvp: 'pending'|'yes'|'no' } }
  rsvpUpdatedAt: null,          // timestamp when RSVP was last changed
  accommodationNeeded: false,   // checkbox: needs hotel block
  arrivalDate: '',              // ISO date, optional
  departureDate: '',            // ISO date, optional
});

const blankKid = (overrides = {}) => ({
  name: '', meal: 'Kids meal', dietary: '', accessibility: '', ...overrides,
});

// Resize & compress an image file to a data URL for storage
const resizeImage = (file, maxSize = 300, quality = 0.75) => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > height && width > maxSize) {
          height = Math.round(height * (maxSize / width));
          width = maxSize;
        } else if (height > maxSize) {
          width = Math.round(width * (maxSize / height));
          height = maxSize;
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = reject;
      img.src = ev.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
};

const headcount = (g) => {
  let c = 0;
  if (g.rsvp === 'yes') c += 1 + (g.kids?.length || 0);
  if (g.plusOne?.allowed && g.plusOne?.rsvp === 'yes') c += 1;
  return c;
};
const potentialHeadcount = (g) =>
  1 + (g.kids?.length || 0) + (g.plusOne?.allowed ? 1 : 0);

const fmtUSD = (n) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n || 0);

const tagColor = (tag) => {
  let h = 0;
  for (let i = 0; i < tag.length; i++) h = (h * 31 + tag.charCodeAt(i)) >>> 0;
  return TAG_PALETTE[h % TAG_PALETTE.length];
};

const initials = (name) => {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
};

const hexToRgb = (hex) => {
  const h = hex.replace('#', '');
  return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
};
const withAlpha = (hex, a) => {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${a})`;
};
const isLight = (hex) => {
  const { r, g, b } = hexToRgb(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.6;
};
const textOn = (hex) => (isLight(hex) ? '#2c2620' : 'white');

// Pad a seats array to exactly `capacity` length, filling with null
const padSeats = (seats, capacity) => {
  const result = [...(seats || [])];
  while (result.length < capacity) result.push(null);
  return result.slice(0, capacity);
};

const getAllAttendees = (guests) => {
  const list = [];
  guests.forEach((g) => {
    if (g.rsvp === 'yes') {
      list.push({ id: g.id, name: g.name, meal: g.meal, type: 'guest', guestId: g.id, tags: g.tags || [], photo: g.photo || null });
      const kidsList = Array.isArray(g.kids) ? g.kids : [];
      kidsList.forEach((kid, i) => {
        const displayName = kid.name && kid.name.trim()
          ? kid.name.trim()
          : `${g.name}'s child ${kidsList.length > 1 ? i + 1 : ''}`.trim();
        list.push({
          id: `${g.id}:kid:${i}`,
          name: displayName,
          meal: kid.meal || 'Kids meal',
          type: 'kid', guestId: g.id, tags: g.tags || [], photo: null,
          dietary: kid.dietary || '', accessibility: kid.accessibility || '',
        });
      });
    }
    if (g.plusOne?.allowed && g.plusOne?.rsvp === 'yes') {
      list.push({
        id: `${g.id}:plus`,
        name: g.plusOne.name || `${g.name}'s +1`,
        meal: g.plusOne.meal, type: 'plus', guestId: g.id, tags: g.tags || [], photo: null,
      });
    }
  });
  return list;
};

// ====== CSV import utilities ======

// RFC-4180-ish CSV parser. Handles quoted fields with commas and escaped quotes.
// Returns array of rows, each an array of strings.
const parseCSV = (text) => {
  if (!text) return [];
  // Strip BOM that Excel loves to add
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);

  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (c === '"' && next === '"') {
        cell += '"';
        i++; // skip the second quote
      } else if (c === '"') {
        inQuotes = false;
      } else {
        cell += c;
      }
    } else {
      if (c === '"') {
        inQuotes = true;
      } else if (c === ',') {
        row.push(cell);
        cell = '';
      } else if (c === '\n' || c === '\r') {
        // Push the row only if we have something
        if (cell !== '' || row.length > 0) {
          row.push(cell);
          rows.push(row);
        }
        row = [];
        cell = '';
        // Skip the \n that follows \r in CRLF endings
        if (c === '\r' && next === '\n') i++;
      } else {
        cell += c;
      }
    }
  }
  // Push last cell/row if file didn't end with a newline
  if (cell !== '' || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
};

// All target fields a CSV column can map to. Order matters for the UI dropdown.
const CSV_TARGET_FIELDS = [
  { key: '', label: '— Skip this column —' },
  { key: 'name', label: 'Name (required)' },
  { key: 'formalSalutation', label: 'Formal salutation' },
  { key: 'email', label: 'Email' },
  { key: 'phone', label: 'Phone' },
  { key: 'street', label: 'Street address' },
  { key: 'city', label: 'City' },
  { key: 'state', label: 'State' },
  { key: 'zip', label: 'Zip / postal code' },
  { key: 'tier', label: 'Wave / tier (matches by name)' },
  { key: 'rsvp', label: 'RSVP (yes / no / pending)' },
  { key: 'side', label: 'Side (a / b)' },
  { key: 'meal', label: 'Meal' },
  { key: 'tags', label: 'Tags (comma- or semicolon-separated)' },
  { key: 'dietary', label: 'Dietary restrictions' },
  { key: 'accessibility', label: 'Accessibility needs' },
  { key: 'notes', label: 'Notes' },
  { key: 'weddingPartyRole', label: 'Wedding party role' },
  { key: 'songRequest', label: 'Song request' },
  { key: 'gift', label: 'Gift' },
  { key: 'plusOneAllowed', label: 'Plus-one allowed (yes/no)' },
  { key: 'plusOneName', label: 'Plus-one name' },
  { key: 'accommodationNeeded', label: 'Accommodation needed (yes/no)' },
  { key: 'arrivalDate', label: 'Arrival date' },
  { key: 'departureDate', label: 'Departure date' },
];

// Auto-detect mapping based on header text. Returns the target field key, or '' if no match.
const autoDetectField = (header) => {
  const h = header.trim().toLowerCase().replace(/[_\-]/g, ' ');
  const matchers = [
    [/^(name|full name|guest( name)?s?|first and last|first name|last name)$/, 'name'],
    [/^(formal salutation|salutation|envelope|envelope address|addressee)$/, 'formalSalutation'],
    [/^(e ?mail|e ?mail address)$/, 'email'],
    [/^(phone|phone number|mobile|cell|telephone|tel)$/, 'phone'],
    [/^(street|address|address 1|street address|address line 1|line 1)$/, 'street'],
    [/^(city|town|locality)$/, 'city'],
    [/^(state|province|region|st)$/, 'state'],
    [/^(zip|zip code|postal code|postcode|post code)$/, 'zip'],
    [/^(wave|tier|group|invitation group|category|priority)$/, 'tier'],
    [/^(rsvp|response|status|attending|reply|reply status)$/, 'rsvp'],
    [/^(side|party|family|wedding party side|bride or groom|bride\/groom)$/, 'side'],
    [/^(meal|entree|dinner|food choice|meal choice|meal preference)$/, 'meal'],
    [/^(tags?|labels?|category|categories)$/, 'tags'],
    [/^(dietary( restrictions)?|allergies|food restrictions|dietary needs)$/, 'dietary'],
    [/^(accessibility( needs)?|special needs|accommodations)$/, 'accessibility'],
    [/^(notes?|comments?|additional notes|remarks)$/, 'notes'],
    [/^(wedding party role|role|party role)$/, 'weddingPartyRole'],
    [/^(song( request)?|music|requested song)$/, 'songRequest'],
    [/^(gift|gifts)$/, 'gift'],
    [/^(plus.?one allowed|allowed plus.?one|\+1 allowed)$/, 'plusOneAllowed'],
    [/^(plus.?one( name)?|partner name|guest of|\+1 name|\+1)$/, 'plusOneName'],
    [/^(accommodation( needed)?|hotel|needs hotel|hotel needed)$/, 'accommodationNeeded'],
    [/^(arrival( date)?|check.?in)$/, 'arrivalDate'],
    [/^(departure( date)?|check.?out)$/, 'departureDate'],
  ];
  for (const [pattern, field] of matchers) {
    if (pattern.test(h)) return field;
  }
  return '';
};

// Normalize values when mapping into a guest. Returns the cleaned value or null to skip.
const normalizeYesNo = (v) => {
  const s = String(v || '').trim().toLowerCase();
  if (['yes', 'y', 'true', '1', 'attending', 'accepted'].includes(s)) return true;
  if (['no', 'n', 'false', '0', 'declined', 'regrets'].includes(s)) return false;
  return null;
};

const normalizeRsvp = (v) => {
  const s = String(v || '').trim().toLowerCase();
  if (['yes', 'y', 'attending', 'accepted', 'will attend'].includes(s)) return 'yes';
  if (['no', 'n', 'declined', 'regrets', 'not attending', "won't attend"].includes(s)) return 'no';
  return 'pending';
};

const normalizeSide = (v, sideALabel, sideBLabel) => {
  const s = String(v || '').trim().toLowerCase();
  if (!s) return '';
  if (s === 'a' || s === 'side a') return 'a';
  if (s === 'b' || s === 'side b') return 'b';
  if (sideALabel && s === sideALabel.toLowerCase()) return 'a';
  if (sideBLabel && s === sideBLabel.toLowerCase()) return 'b';
  // Common shortcuts — heuristic only
  if (['bride', "bride's side", 'her', 'hers'].includes(s)) return 'a';
  if (['groom', "groom's side", 'his'].includes(s)) return 'b';
  return '';
};

const normalizeDate = (v) => {
  const s = String(v || '').trim();
  if (!s) return '';
  // If it's already YYYY-MM-DD, keep it
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  // Try parsing — if Date can read it, format as ISO
  const d = new Date(s);
  if (!isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  return ''; // unparseable, drop it
};

// Generate a full realistic sample dataset for testing/demo
const buildSampleData = () => {
  const t1 = 'tsample1', t2 = 'tsample2', t3 = 'tsample3';
  const tables = [
    { id: 'tbl1', name: 'Table 1 — Head Table', capacity: 6, shape: 'rectangular', seats: Array(6).fill(null) },
    { id: 'tbl2', name: 'Table 2 — College Crew', capacity: 8, shape: 'round', seats: Array(8).fill(null) },
    { id: 'tbl3', name: "Table 3 — Sarah's Family", capacity: 8, shape: 'round', seats: Array(8).fill(null) },
    { id: 'tbl4', name: "Table 4 — James's Family", capacity: 8, shape: 'round', seats: Array(8).fill(null) },
    { id: 'tbl5', name: 'Table 5 — Out of Towners', capacity: 8, shape: 'round', seats: Array(8).fill(null) },
  ];

  const guest = (overrides) => ({
    ...blankGuest(overrides.tierId || t1),
    id: newId('g'),
    ...overrides,
  });

  // Helper: create a timestamp N days before today, for realistic RSVP activity
  const daysAgo = (n) => {
    const d = new Date();
    d.setDate(d.getDate() - n);
    d.setHours(9 + (n % 10), 0, 0, 0); // stagger throughout the day
    return d.toISOString();
  };

  const guests = [
    // ====== Wave 1 — Inner Circle (invited, most RSVP'd) ======
    guest({
      tierId: t1, name: 'Maya Patel', rsvp: 'yes', meal: 'Vegetarian', side: 'a',
      tags: ['Bridal party', 'College friends'],
      email: 'maya.patel@gmail.com', phone: '(415) 555-0142',
      address: { street: '1847 Steiner St', city: 'San Francisco', state: 'CA', zip: '94115' },
      formalSalutation: 'Ms. Maya Patel and Mr. Arjun Shah',
      weddingPartyRole: 'Maid of Honor',
      songRequest: "Dancing Queen — ABBA",
      plusOne: { allowed: true, name: 'Arjun Shah', rsvp: 'yes', meal: 'Chicken' },
      invitationStatus: { saveTheDateSent: true, inviteSent: true, thankYouSent: false },
      dietary: 'No nuts',
      rsvpUpdatedAt: daysAgo(21),
    }),
    guest({
      tierId: t1, name: 'Marcus Chen', rsvp: 'yes', meal: 'Beef', side: 'b',
      tags: ['Bridal party', 'Work'],
      email: 'mchen@example.com', phone: '(650) 555-0198',
      address: { street: '42 Oak Terrace', city: 'Palo Alto', state: 'CA', zip: '94301' },
      formalSalutation: 'Mr. Marcus Chen and Ms. Elena Rodriguez',
      weddingPartyRole: 'Best Man',
      songRequest: "Don't Stop Believin' — Journey",
      plusOne: { allowed: true, name: 'Elena Rodriguez', rsvp: 'yes', meal: 'Fish' },
      invitationStatus: { saveTheDateSent: true, inviteSent: true, thankYouSent: true },
      gift: 'Williams Sonoma cookware set',
      rsvpUpdatedAt: daysAgo(19),
    }),
    guest({
      tierId: t1, name: 'Grandma Rose', rsvp: 'yes', meal: 'Fish', side: 'a',
      tags: ['Family', 'VIP'],
      phone: '(408) 555-0166',
      address: { street: '15 Magnolia Ln', city: 'San Jose', state: 'CA', zip: '95125' },
      formalSalutation: 'Mrs. Rose Patel',
      weddingPartyRole: 'Grandparent',
      accessibility: 'Wheelchair accessible seating, reserved near ceremony aisle',
      dietary: 'Low sodium',
      notes: 'Please seat her with family who can help her',
      invitationStatus: { saveTheDateSent: true, inviteSent: true, thankYouSent: false },
      rsvpUpdatedAt: daysAgo(25),
    }),
    guest({
      tierId: t1, name: 'David Chen', rsvp: 'yes', meal: 'Chicken', side: 'b',
      tags: ['Family', 'VIP'],
      email: 'davidchen@example.com',
      address: { street: '128 Elm St', city: 'Menlo Park', state: 'CA', zip: '94025' },
      formalSalutation: 'Mr. and Mrs. David Chen',
      weddingPartyRole: 'Parent of the Couple',
      songRequest: 'At Last — Etta James',
      plusOne: { allowed: true, name: 'Linda Chen', rsvp: 'yes', meal: 'Chicken' },
      invitationStatus: { saveTheDateSent: true, inviteSent: true, thankYouSent: true },
      gift: 'Cash gift — $500',
      notes: "James's parents",
      rsvpUpdatedAt: daysAgo(28),
    }),
    guest({
      tierId: t1, name: 'Priya Patel', rsvp: 'yes', meal: 'Vegetarian', side: 'a',
      tags: ['Family', 'VIP'],
      email: 'priyap@example.com',
      address: { street: '1847 Steiner St', city: 'San Francisco', state: 'CA', zip: '94115' },
      formalSalutation: 'Dr. and Dr. Rohan Patel',
      weddingPartyRole: 'Parent of the Couple',
      songRequest: 'Tum Hi Ho — Arijit Singh',
      plusOne: { allowed: true, name: 'Rohan Patel', rsvp: 'yes', meal: 'Vegetarian' },
      kids: [{ name: 'Ava', meal: 'Kids meal' }],
      invitationStatus: { saveTheDateSent: true, inviteSent: true, thankYouSent: false },
      notes: "Sarah's parents, bringing 4-year-old niece",
      rsvpUpdatedAt: daysAgo(28),
    }),
    guest({
      tierId: t1, name: 'Jamal Washington', rsvp: 'yes', meal: 'Beef', side: 'b',
      tags: ['Bridal party', 'College friends'],
      email: 'jamal.w@example.com', phone: '(510) 555-0123',
      address: { street: '2890 Shattuck Ave', city: 'Berkeley', state: 'CA', zip: '94705' },
      formalSalutation: 'Mr. Jamal Washington',
      weddingPartyRole: 'Groomsman',
      songRequest: 'September — Earth, Wind & Fire',
      invitationStatus: { saveTheDateSent: true, inviteSent: true, thankYouSent: false },
      rsvpUpdatedAt: daysAgo(17),
    }),
    guest({
      tierId: t1, name: 'Emma Thompson', rsvp: 'no', side: 'a',
      tags: ['Bridal party', 'College friends'],
      email: 'emma.t@example.com',
      address: { street: '55 Maple Dr', city: 'London', state: 'UK', zip: 'SW1A 1AA' },
      formalSalutation: 'Ms. Emma Thompson',
      weddingPartyRole: 'Bridesmaid',
      plusOne: { allowed: true, name: '', rsvp: 'pending', meal: '' },
      invitationStatus: { saveTheDateSent: true, inviteSent: true, thankYouSent: false },
      notes: 'Flying in from London — sadly cannot make it this time',
      rsvpUpdatedAt: daysAgo(14),
    }),

    // ====== Wave 2 — Family & Close Friends (invited, partial RSVPs) ======
    guest({
      tierId: t2, name: 'Carol Henderson', rsvp: 'yes', meal: 'Chicken', side: 'a',
      tags: ['Family'],
      email: 'carolbob@example.com',
      address: { street: '88 Redwood Rd', city: 'Mill Valley', state: 'CA', zip: '94941' },
      formalSalutation: 'Mr. and Mrs. Robert Henderson',
      songRequest: 'I Will Always Love You — Whitney Houston',
      plusOne: { allowed: true, name: 'Bob Henderson', rsvp: 'yes', meal: 'Beef' },
      kids: [
        { name: 'Emma', meal: 'Kids meal' },
        { name: 'Oliver', meal: 'Chicken', dietary: 'Peanut allergy' },
      ],
      invitationStatus: { saveTheDateSent: true, inviteSent: true, thankYouSent: false },
      notes: 'Kids are 8 and 10',
      rsvpUpdatedAt: daysAgo(12),
    }),
    guest({
      tierId: t2, name: 'Sophia Martinez', rsvp: 'yes', meal: 'Vegan', side: 'a',
      tags: ['College friends', 'Out of town', 'Needs hotel'],
      email: 'sophia.m@example.com', phone: '(212) 555-0177',
      address: { street: '410 W 42nd St', city: 'New York', state: 'NY', zip: '10036' },
      formalSalutation: 'Ms. Sophia Martinez',
      weddingPartyRole: 'Bridesmaid',
      songRequest: 'Empire State of Mind — Jay-Z',
      dietary: 'Strict vegan, no honey',
      invitationStatus: { saveTheDateSent: true, inviteSent: true, thankYouSent: false },
      accommodationNeeded: true,
      arrivalDate: '2026-09-12',
      departureDate: '2026-09-15',
      rsvpUpdatedAt: daysAgo(11),
    }),
    guest({
      tierId: t2, name: 'Kenji Tanaka', rsvp: 'pending', side: 'b',
      tags: ['Work', 'Needs hotel', 'Out of town'],
      email: 'kenji.t@example.com',
      address: { street: '2-3-1 Shibuya', city: 'Tokyo', state: 'Japan', zip: '150-0002' },
      formalSalutation: 'Mr. Kenji Tanaka',
      invitationStatus: { saveTheDateSent: true, inviteSent: true, thankYouSent: false },
      notes: 'Might not be able to travel — give until 3 weeks out',
      accommodationNeeded: true,
    }),
    guest({
      tierId: t2, name: 'Rachel Goldberg', rsvp: 'yes', meal: 'Chicken', side: 'b',
      tags: ['Family', 'Needs hotel', 'Out of town'],
      email: 'goldbergs@example.com',
      address: { street: '672 Cedar Ln', city: 'Austin', state: 'TX', zip: '78704' },
      formalSalutation: 'The Goldberg Family',
      songRequest: 'Hava Nagila',
      plusOne: { allowed: true, name: 'Ben Goldberg', rsvp: 'yes', meal: 'Chicken' },
      kids: [
        { name: 'Noah', meal: 'Kids meal' },
        { name: 'Leah', meal: 'Kids meal' },
        { name: 'Max', meal: 'Kids meal', dietary: 'Gluten-free' },
      ],
      invitationStatus: { saveTheDateSent: true, inviteSent: true, thankYouSent: false },
      dietary: 'Kosher when possible',
      accommodationNeeded: true,
      arrivalDate: '2026-09-13',
      departureDate: '2026-09-15',
      rsvpUpdatedAt: daysAgo(9),
    }),
    guest({
      tierId: t2, name: 'Fatima Al-Rashid', rsvp: 'yes', meal: 'Fish', side: 'a',
      tags: ['College friends', 'Out of town'],
      email: 'fatima.ar@example.com',
      address: { street: '1520 N Lamar Blvd', city: 'Austin', state: 'TX', zip: '78703' },
      formalSalutation: 'Ms. Fatima Al-Rashid',
      songRequest: 'Crazy in Love — Beyoncé',
      invitationStatus: { saveTheDateSent: true, inviteSent: true, thankYouSent: false },
      dietary: 'Halal',
      accommodationNeeded: true,
      arrivalDate: '2026-09-12',
      departureDate: '2026-09-15',
      rsvpUpdatedAt: daysAgo(8),
    }),
    guest({
      tierId: t2, name: 'Tyler Brooks', rsvp: 'no', side: 'b',
      tags: ['Work'],
      email: 'tyler.brooks@example.com',
      formalSalutation: 'Mr. Tyler Brooks',
      invitationStatus: { saveTheDateSent: true, inviteSent: true, thankYouSent: false },
      notes: 'Scheduling conflict — will send a gift',
      rsvpUpdatedAt: daysAgo(7),
    }),
    guest({
      tierId: t2, name: 'Mei-Lin Wong', rsvp: 'pending', side: 'b',
      tags: ['High school friends', 'Out of town'],
      email: 'meilin.w@example.com', phone: '(206) 555-0144',
      address: { street: '1201 Pine St', city: 'Seattle', state: 'WA', zip: '98101' },
      formalSalutation: 'Ms. Mei-Lin Wong',
      invitationStatus: { saveTheDateSent: true, inviteSent: true, thankYouSent: false },
      accommodationNeeded: true,
    }),
    guest({
      tierId: t2, name: 'Ramón Flores', rsvp: 'yes', meal: 'Beef', side: 'a',
      tags: ['Neighbors'],
      email: 'ramon.f@example.com',
      address: { street: '1851 Steiner St', city: 'San Francisco', state: 'CA', zip: '94115' },
      formalSalutation: 'Mr. Ramón Flores',
      songRequest: 'La Bamba — Ritchie Valens',
      accessibility: 'Hard of hearing — seat near the front',
      invitationStatus: { saveTheDateSent: true, inviteSent: true, thankYouSent: false },
      rsvpUpdatedAt: daysAgo(5),
    }),
    guest({
      tierId: t2, name: 'Reverend Martinez', rsvp: 'yes', meal: 'Chicken', side: 'b',
      tags: ['Church', 'VIP'],
      email: 'rev.martinez@example.com', phone: '(415) 555-0188',
      address: { street: '2100 Mission St', city: 'San Francisco', state: 'CA', zip: '94110' },
      formalSalutation: 'Reverend Elena Martinez',
      weddingPartyRole: 'Officiant',
      invitationStatus: { saveTheDateSent: true, inviteSent: true, thankYouSent: false },
      notes: 'Officiating the ceremony — arrive at 3:30 PM for run-through',
      rsvpUpdatedAt: daysAgo(3),
    }),
    guest({
      tierId: t2, name: 'Uncle Frank', rsvp: 'yes', meal: 'Beef', side: 'a',
      tags: ['Family'],
      email: 'frank@example.com', phone: '(773) 555-0166',
      address: { street: '2045 N Lincoln Ave', city: 'Chicago', state: 'IL', zip: '60614' },
      formalSalutation: 'Mr. and Mrs. Frank Patel',
      songRequest: 'Sweet Caroline — Neil Diamond',
      plusOne: { allowed: true, name: 'Aunt Linda', rsvp: 'yes', meal: 'Chicken' },
      invitationStatus: { saveTheDateSent: true, inviteSent: true, thankYouSent: true },
      gift: 'Crate & Barrel crystal decanter set',
      accommodationNeeded: true,
      arrivalDate: '2026-09-12',
      departureDate: '2026-09-16',
      rsvpUpdatedAt: daysAgo(12),
    }),
    guest({
      tierId: t2, name: 'The Patels — New England', rsvp: 'yes', meal: 'Fish', side: 'a',
      tags: ['Family', 'Out of town'],
      email: 'patelsma@example.com',
      address: { street: '89 Brattle St', city: 'Cambridge', state: 'MA', zip: '02138' },
      formalSalutation: 'Dr. and Mrs. Amit Patel',
      plusOne: { allowed: true, name: 'Anjali Patel', rsvp: 'yes', meal: 'Fish' },
      kids: [
        { name: 'Rohan', meal: 'Kids meal' },
      ],
      invitationStatus: { saveTheDateSent: true, inviteSent: true, thankYouSent: false },
      accommodationNeeded: true,
      arrivalDate: '2026-09-13',
      departureDate: '2026-09-15',
      rsvpUpdatedAt: daysAgo(11),
    }),
    guest({
      tierId: t2, name: 'Natasha Romanov', rsvp: 'pending', side: 'a',
      tags: ['College friends', 'Out of town'],
      email: 'natasha.r@example.com', phone: '(305) 555-0144',
      address: { street: '1441 Ocean Dr', city: 'Miami Beach', state: 'FL', zip: '33139' },
      formalSalutation: 'Ms. Natasha Romanov',
      invitationStatus: { saveTheDateSent: true, inviteSent: true, thankYouSent: false },
      notes: 'Travel conflict with her sister\u2019s baby shower — trying to work it out',
      accommodationNeeded: true,
    }),
    guest({
      tierId: t2, name: 'Alex Reyes', rsvp: 'yes', meal: 'Vegetarian', side: 'b',
      tags: ['Work', 'Out of town'],
      email: 'alex.r@example.com',
      address: { street: '1440 Larimer St', city: 'Denver', state: 'CO', zip: '80202' },
      formalSalutation: 'Mx. Alex Reyes',
      songRequest: 'Rocky Mountain High — John Denver',
      invitationStatus: { saveTheDateSent: true, inviteSent: true, thankYouSent: false },
      dietary: 'No mushrooms',
      accommodationNeeded: true,
      arrivalDate: '2026-09-13',
      departureDate: '2026-09-15',
      rsvpUpdatedAt: daysAgo(11), // Same day as Sophia — cluster for chart bump
    }),
    guest({
      tierId: t2, name: 'Coach Thompson', rsvp: 'yes', meal: 'Beef', side: 'b',
      tags: ['High school friends'],
      email: 'coach.t@example.com',
      address: { street: '312 Lafayette Ave', city: 'Oakland', state: 'CA', zip: '94610' },
      formalSalutation: 'Mr. Raymond Thompson',
      songRequest: "We Are the Champions — Queen",
      invitationStatus: { saveTheDateSent: true, inviteSent: true, thankYouSent: false },
      notes: "James's high school basketball coach",
      rsvpUpdatedAt: daysAgo(9),
    }),
    guest({
      tierId: t2, name: 'Jenny & Paul Nakamura', rsvp: 'yes', meal: 'Fish', side: 'a',
      tags: ['Neighbors', 'Family'],
      email: 'nakamuras@example.com',
      address: { street: '1855 Steiner St', city: 'San Francisco', state: 'CA', zip: '94115' },
      formalSalutation: 'Mr. and Mrs. Paul Nakamura',
      plusOne: { allowed: true, name: 'Paul Nakamura', rsvp: 'yes', meal: 'Fish' },
      invitationStatus: { saveTheDateSent: true, inviteSent: true, thankYouSent: false },
      rsvpUpdatedAt: daysAgo(8), // Cluster with Fatima
    }),
    guest({
      tierId: t2, name: 'Derek & Val Okonkwo', rsvp: 'pending', side: 'b',
      tags: ['Work', 'Needs hotel', 'Out of town'],
      email: 'okonkwo.d@example.com', phone: '(312) 555-0133',
      address: { street: '300 N Michigan Ave', city: 'Chicago', state: 'IL', zip: '60601' },
      formalSalutation: 'Mr. and Mrs. Derek Okonkwo',
      plusOne: { allowed: true, name: 'Val Okonkwo', rsvp: 'pending', meal: '' },
      invitationStatus: { saveTheDateSent: true, inviteSent: true, thankYouSent: false },
      accommodationNeeded: true,
    }),
    guest({
      tierId: t2, name: 'Grandpa Walter', rsvp: 'pending', side: 'b',
      tags: ['Family', 'VIP'],
      phone: '(215) 555-0155',
      address: { street: '708 Walnut St', city: 'Philadelphia', state: 'PA', zip: '19106' },
      formalSalutation: 'Mr. Walter Chen',
      weddingPartyRole: 'Grandparent',
      invitationStatus: { saveTheDateSent: true, inviteSent: true, thankYouSent: false },
      accessibility: 'Needs a chair during cocktail hour — long-standing back issue',
      accommodationNeeded: true,
      notes: 'Will call by phone — 92 years old, not great with email',
    }),
    guest({
      tierId: t2, name: 'Beth Harper', rsvp: 'pending', side: 'a',
      tags: ['Work'],
      email: 'beth.harper@example.com',
      address: { street: '1200 Main St', city: 'San Mateo', state: 'CA', zip: '94402' },
      formalSalutation: 'Ms. Beth Harper',
      invitationStatus: { saveTheDateSent: true, inviteSent: true, thankYouSent: false },
    }),

    // ====== Wave 3 — Extended Network (NOT invited yet) ======
    guest({
      tierId: t3, name: 'Dana Kim', rsvp: 'pending', side: 'b',
      tags: ['Work'],
      email: 'dana.k@example.com',
      invitationStatus: { saveTheDateSent: false, inviteSent: false, thankYouSent: false },
    }),
    guest({
      tierId: t3, name: 'Priyanka Rao', rsvp: 'pending', side: 'b',
      tags: ['Work'],
      email: 'priyanka.r@example.com',
      invitationStatus: { saveTheDateSent: false, inviteSent: false, thankYouSent: false },
    }),
    guest({
      tierId: t3, name: 'Cousin Teresa', rsvp: 'pending', side: 'a',
      tags: ['Family', 'Out of town'],
      address: { street: '44 Birch Ct', city: 'Portland', state: 'OR', zip: '97205' },
      formalSalutation: 'Ms. Teresa Patel',
      invitationStatus: { saveTheDateSent: false, inviteSent: false, thankYouSent: false },
      plusOne: { allowed: true, name: '', rsvp: 'pending', meal: '' },
    }),
    guest({
      tierId: t3, name: 'Jake Sullivan', rsvp: 'pending', side: 'a',
      tags: ['College friends', 'Out of town'],
      email: 'jake@example.com',
      address: { street: '2200 SE Hawthorne Blvd', city: 'Portland', state: 'OR', zip: '97214' },
      formalSalutation: 'Mr. Jake Sullivan',
      invitationStatus: { saveTheDateSent: false, inviteSent: false, thankYouSent: false },
      notes: 'On the fence — invite if we stay under budget',
    }),
    guest({
      tierId: t3, name: 'Aisha Johnson', rsvp: 'pending', side: 'a',
      tags: ['High school friends'],
      email: 'aisha.j@example.com',
      invitationStatus: { saveTheDateSent: false, inviteSent: false, thankYouSent: false },
    }),
    guest({
      tierId: t3, name: 'The Book Club', rsvp: 'pending', side: 'a',
      tags: ['College friends', 'Neighbors'],
      email: 'bookclub@example.com',
      address: { street: '2400 Fillmore St', city: 'San Francisco', state: 'CA', zip: '94115' },
      formalSalutation: 'Ms. Janet Wu and Ms. Olivia Park',
      plusOne: { allowed: true, name: '', rsvp: 'pending', meal: '' },
      invitationStatus: { saveTheDateSent: false, inviteSent: false, thankYouSent: false },
      notes: 'Janet and Olivia — if we have room',
    }),
    guest({
      tierId: t3, name: 'Chris Okafor', rsvp: 'pending', side: 'b',
      tags: ['Work'],
      email: 'chris.o@example.com',
      invitationStatus: { saveTheDateSent: false, inviteSent: false, thankYouSent: false },
      notes: 'New hire on the team — borderline for invite',
    }),
    guest({
      tierId: t3, name: 'The Rossi Cousins', rsvp: 'pending', side: 'b',
      tags: ['Family', 'Out of town'],
      address: { street: '88 Scott Rd', city: 'Toronto', state: 'ON', zip: 'M4W 1A2' },
      formalSalutation: 'Mr. Tony Rossi and Ms. Mia Rossi',
      invitationStatus: { saveTheDateSent: false, inviteSent: false, thankYouSent: false },
      notes: 'Would be lovely but Canada adds travel cost',
    }),
  ];

  // Seat a few people for the demo — use the generated guest IDs
  const gid = (sub) => guests.find((g) => g.name.toLowerCase().includes(sub.toLowerCase()))?.id;
  const plusId = (sub) => `${gid(sub)}:plus`;
  const kidId = (sub, i = 0) => `${gid(sub)}:kid:${i}`;

  // Table 1 — Head Table (bridal party + MOH/Best Man)
  tables[0].seats = [gid('Maya'), plusId('Maya'), gid('Marcus'), plusId('Marcus'), gid('Reverend'), null];

  // Table 2 — College Crew
  tables[1].seats = [gid('Jamal'), gid('Sophia'), gid('Fatima'), gid('Alex Reyes'), null, null, null, null];

  // Table 3 — Sarah's family (side a)
  tables[2].seats = [gid('Grandma Rose'), gid('Priya'), plusId('Priya'), kidId('Priya'), gid('Ramón'), gid('Uncle Frank'), plusId('Uncle Frank'), null];

  // Table 4 — James's family (side b)
  tables[3].seats = [gid('David'), plusId('David'), gid('Carol'), plusId('Carol'), kidId('Carol', 0), kidId('Carol', 1), gid('Coach'), null];

  // Table 5 — Out of Towners (new — for the expanded group)
  tables[4].seats = [gid('New England'), plusId('New England'), kidId('New England'), gid('Jenny'), plusId('Jenny'), null, null, null];

  return {
    settings: {
      coupleNames: 'Sarah & James',
      weddingDate: '',
      weddingDateISO: '2026-09-14',
      venue: 'Big Sur, CA',
      rsvpDeadline: '2026-08-14',
      guestGoal: 80,
      costPerGuest: 185,
      budgetGoal: 12000,
      sideALabel: "Sarah's side",
      sideBLabel: "James's side",
      expectedAttendanceRate: 80,
      accentColor: '#5a6d57',
      sideAColor: '#a8b89a',
      sideBColor: '#c8a890',
      mealOptions: [...DEFAULT_MEAL_OPTIONS],
      couplePhoto: null,
      events: [...DEFAULT_EVENTS],
    },
    tiers: [
      { id: t1, name: 'Wave 1 — Inner Circle', invited: true },
      { id: t2, name: 'Wave 2 — Family & Close Friends', invited: true },
      { id: t3, name: 'Wave 3 — Extended Network', invited: false },
    ],
    guests,
    households: [],
    savedTags: [...PRESET_TAGS, 'Church', 'High school friends', 'Neighbors'].filter((t, i, a) => a.indexOf(t) === i),
    tables,
  };
};

const ThemeContext = createContext({
  accent: '#5a6d57', accentSoft: '#dde6d6', accentText: 'white',
  sideA: '#5a6d57', sideB: '#b89968',
  mealOptions: DEFAULT_MEAL_OPTIONS,
});
const useTheme = () => useContext(ThemeContext);

// Drag context — lets components know what's being dragged for visual feedback
const DragContext = createContext({ draggingId: null, setDraggingId: () => {} });
const useDrag = () => useContext(DragContext);

// ====== MAIN ======
export default function WeddingTracker() {
  const [data, setData] = useState(DEFAULT_DATA);
  const [loaded, setLoaded] = useState(false);
  const [editingGuest, setEditingGuest] = useState(null);
  const [showImport, setShowImport] = useState(null);
  const [showSettings, setShowSettings] = useState(false);
  const [expanded, setExpanded] = useState({});
  const [view, setView] = useState('list');
  const [search, setSearch] = useState('');
  const [filterRsvp, setFilterRsvp] = useState('all');
  const [filterSide, setFilterSide] = useState('all');
  const [filterTag, setFilterTag] = useState('');
  const [sortBy, setSortBy] = useState('added');
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [draggingId, setDraggingId] = useState(null);
  const [confirmDialog, setConfirmDialog] = useState(null); // { message, confirmLabel, danger, onConfirm }
  const [autoSeatResult, setAutoSeatResult] = useState(null); // { seated, skipped, snapshot, at }
  const [showCsvImport, setShowCsvImport] = useState(false);

  useEffect(() => {
    (async () => {
      for (const key of OLD_KEYS) {
        try { await window.storage.delete(key); } catch {}
      }
      try {
        const result = await window.storage.get(STORAGE_KEY);
        if (result?.value) {
          const parsed = JSON.parse(result.value);
          parsed.settings = { ...DEFAULT_DATA.settings, ...parsed.settings };
          parsed.guests = parsed.guests.map((g) => {
            const merged = { ...blankGuest(g.tierId), ...g };
            // Migrate legacy kids: number → array of default-meal entries
            if (typeof merged.kids === 'number') {
              const n = Math.max(0, merged.kids);
              merged.kids = Array.from({ length: n }, () => blankKid());
            } else if (!Array.isArray(merged.kids)) {
              merged.kids = [];
            } else {
              // Ensure every kid has all expected fields (for data from before dietary/accessibility existed)
              merged.kids = merged.kids.map((k) => ({ ...blankKid(), ...k }));
            }
            return merged;
          });
          parsed.savedTags = parsed.savedTags || [...PRESET_TAGS];
          // Migrate tables: ensure seats are dense (length === capacity)
          parsed.tables = (parsed.tables || []).map((t) => ({
            ...t, seats: padSeats(t.seats, t.capacity),
          }));
          setData(parsed);
          const exp = {};
          parsed.tiers.forEach((t, i) => (exp[t.id] = i === 0));
          setExpanded(exp);
        } else {
          setExpanded({ t1: true });
        }
      } catch {
        setExpanded({ t1: true });
      }
      setLoaded(true);
    })();
  }, []);

  useEffect(() => {
    if (!loaded) return;
    (async () => {
      try { await window.storage.set(STORAGE_KEY, JSON.stringify(data)); }
      catch (e) { console.error('Save failed', e); }
    })();
  }, [data, loaded]);

  const theme = useMemo(() => ({
    accent: data.settings.accentColor,
    accentSoft: withAlpha(data.settings.accentColor, 0.18),
    accentSoftBg: withAlpha(data.settings.accentColor, 0.08),
    accentText: textOn(data.settings.accentColor),
    sideA: data.settings.sideAColor,
    sideB: data.settings.sideBColor,
    mealOptions: data.settings.mealOptions || DEFAULT_MEAL_OPTIONS,
  }), [data.settings.accentColor, data.settings.sideAColor, data.settings.sideBColor, data.settings.mealOptions]);

  const attendees = useMemo(() => getAllAttendees(data.guests), [data.guests]);
  const attendeeMap = useMemo(() => {
    const m = new Map();
    attendees.forEach((a) => m.set(a.id, a));
    return m;
  }, [attendees]);

  const seatedAt = useMemo(() => {
    const m = new Map();
    data.tables.forEach((t) => {
      t.seats.forEach((sid) => { if (sid) m.set(sid, t.id); });
    });
    return m;
  }, [data.tables]);

  const stats = useMemo(() => {
    const totalAttending = data.guests.reduce((s, g) => s + headcount(g), 0);
    const yes = data.guests.filter((g) => g.rsvp === 'yes').length;
    const no = data.guests.filter((g) => g.rsvp === 'no').length;
    const pending = data.guests.filter((g) => g.rsvp === 'pending').length;
    const cost = totalAttending * (Number(data.settings.costPerGuest) || 0);
    const rate = (Number(data.settings.expectedAttendanceRate) || 80) / 100;
    const projectedFromPending = data.guests
      .filter((g) => g.rsvp === 'pending')
      .reduce((s, g) => s + potentialHeadcount(g) * rate, 0);
    const projected = Math.round(totalAttending + projectedFromPending);
    const invitedCount = data.guests.filter((g) => g.invitationStatus?.inviteSent).length;
    const sideA = data.guests.reduce((s, g) => g.side === 'a' ? s + headcount(g) : s, 0);
    const sideB = data.guests.reduce((s, g) => g.side === 'b' ? s + headcount(g) : s, 0);
    return { totalAttending, yes, no, pending, cost, projected, invitedCount, sideA, sideB };
  }, [data]);

  const mealCounts = useMemo(() => {
    const counts = {};
    attendees.forEach((a) => { if (a.meal) counts[a.meal] = (counts[a.meal] || 0) + 1; });
    return Object.entries(counts).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
  }, [attendees]);

  const waveBreakdown = useMemo(() => {
    return data.tiers.map((t) => {
      const guests = data.guests.filter((g) => g.tierId === t.id);
      return {
        id: t.id, name: t.name, invited: t.invited,
        Yes: guests.filter((g) => g.rsvp === 'yes').length,
        No: guests.filter((g) => g.rsvp === 'no').length,
        Pending: guests.filter((g) => g.rsvp === 'pending').length,
        total: guests.length,
      };
    });
  }, [data]);

  const allTags = useMemo(() => {
    const set = new Set(data.savedTags || []);
    data.guests.forEach((g) => (g.tags || []).forEach((t) => set.add(t)));
    return Array.from(set).sort();
  }, [data]);

  const tierStats = (tierId) => {
    const guests = data.guests.filter((g) => g.tierId === tierId);
    return {
      total: guests.length,
      attending: guests.reduce((s, g) => s + headcount(g), 0),
      yes: guests.filter((g) => g.rsvp === 'yes').length,
      no: guests.filter((g) => g.rsvp === 'no').length,
      pending: guests.filter((g) => g.rsvp === 'pending').length,
    };
  };

  const guestMatches = (g) => {
    if (search && !g.name.toLowerCase().includes(search.toLowerCase()) &&
        !g.email.toLowerCase().includes(search.toLowerCase())) return false;
    if (filterRsvp !== 'all' && g.rsvp !== filterRsvp) return false;
    if (filterSide !== 'all' && g.side !== filterSide) return false;
    if (filterTag && !(g.tags || []).includes(filterTag)) return false;
    return true;
  };

  const sortGuests = (arr) => {
    const sorted = [...arr];
    if (sortBy === 'name') sorted.sort((a, b) => a.name.localeCompare(b.name));
    else if (sortBy === 'rsvp') {
      const order = { yes: 0, pending: 1, no: 2 };
      sorted.sort((a, b) => order[a.rsvp] - order[b.rsvp]);
    }
    return sorted;
  };

  const toggleSelect = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };
  const selectMany = (ids) => {
    setSelectedIds((prev) => { const next = new Set(prev); ids.forEach((id) => next.add(id)); return next; });
  };
  const deselectMany = (ids) => {
    setSelectedIds((prev) => { const next = new Set(prev); ids.forEach((id) => next.delete(id)); return next; });
  };
  const clearSelection = () => setSelectedIds(new Set());

  const bulkSetRsvp = (rsvp) => {
    if (!rsvp) return;
    const now = new Date().toISOString();
    setData((d) => ({ ...d, guests: d.guests.map((g) => selectedIds.has(g.id) ? { ...g, rsvp, rsvpUpdatedAt: now } : g) }));
    clearSelection();
  };
  const bulkMoveToWave = (tierId) => {
    if (!tierId) return;
    setData((d) => ({ ...d, guests: d.guests.map((g) => selectedIds.has(g.id) ? { ...g, tierId } : g) }));
    clearSelection();
  };
  const bulkAddTag = (tag) => {
    if (!tag) return;
    setData((d) => {
      const nd = {
        ...d,
        guests: d.guests.map((g) => {
          if (!selectedIds.has(g.id)) return g;
          const tags = g.tags || [];
          if (tags.includes(tag)) return g;
          return { ...g, tags: [...tags, tag] };
        }),
      };
      if (!(d.savedTags || []).includes(tag)) nd.savedTags = [...(d.savedTags || []), tag];
      return nd;
    });
  };
  const bulkMarkInvited = () => {
    setData((d) => ({
      ...d,
      guests: d.guests.map((g) => selectedIds.has(g.id)
        ? { ...g, invitationStatus: { ...g.invitationStatus, inviteSent: true } } : g),
    }));
    clearSelection();
  };
  const bulkDelete = () => {
    const count = selectedIds.size;
    setConfirmDialog({
      title: `Delete ${count} ${count === 1 ? 'guest' : 'guests'}?`,
      message: 'This permanently removes the selected guests along with any seating assignments they have. This cannot be undone.',
      confirmLabel: `Delete ${count === 1 ? 'guest' : `${count} guests`}`,
      danger: true,
      onConfirm: () => {
        setData((d) => {
          const nd = { ...d, guests: d.guests.filter((g) => !selectedIds.has(g.id)) };
          const validIds = new Set(getAllAttendees(nd.guests).map((a) => a.id));
          nd.tables = nd.tables.map((t) => ({
            ...t, seats: t.seats.map((s) => (s && validIds.has(s)) ? s : null),
          }));
          return nd;
        });
        clearSelection();
      },
    });
  };

  const saveTag = (tag) => {
    const t = tag.trim();
    if (!t) return;
    setData((d) => {
      if ((d.savedTags || []).includes(t)) return d;
      return { ...d, savedTags: [...(d.savedTags || []), t] };
    });
  };

  const updateGuest = (g) => {
    const newTags = (g.tags || []).filter((t) => !(data.savedTags || []).includes(t));
    setData((d) => {
      const nd = { ...d };
      // Stamp rsvpUpdatedAt if the RSVP value changed
      const existing = g.id ? d.guests.find((x) => x.id === g.id) : null;
      const rsvpChanged = existing && existing.rsvp !== g.rsvp;
      const guestToSave = rsvpChanged ? { ...g, rsvpUpdatedAt: new Date().toISOString() } : g;
      if (g.id) nd.guests = d.guests.map((x) => (x.id === g.id ? guestToSave : x));
      else nd.guests = [...d.guests, { ...guestToSave, id: newId('g'), rsvpUpdatedAt: guestToSave.rsvp !== 'pending' ? new Date().toISOString() : null }];
      if (newTags.length > 0) nd.savedTags = [...(d.savedTags || []), ...newTags];
      const validIds = new Set(getAllAttendees(nd.guests).map((a) => a.id));
      nd.tables = nd.tables.map((t) => ({
        ...t, seats: t.seats.map((s) => (s && validIds.has(s)) ? s : null),
      }));
      return nd;
    });
    setEditingGuest(null);
  };

  const deleteGuest = (id) => {
    setData((d) => {
      const nd = { ...d, guests: d.guests.filter((g) => g.id !== id) };
      const validIds = new Set(getAllAttendees(nd.guests).map((a) => a.id));
      nd.tables = nd.tables.map((t) => ({
        ...t, seats: t.seats.map((s) => (s && validIds.has(s)) ? s : null),
      }));
      return nd;
    });
  };

  const moveGuest = (guestId, newTierId) => {
    setData((d) => ({ ...d, guests: d.guests.map((g) => (g.id === guestId ? { ...g, tierId: newTierId } : g)) }));
  };

  const addTier = () => {
    const id = newId('t');
    setData((d) => ({ ...d, tiers: [...d.tiers, { id, name: `Wave ${d.tiers.length + 1}`, invited: false }] }));
    setExpanded((e) => ({ ...e, [id]: true }));
  };
  const updateTier = (id, updates) => {
    setData((d) => ({ ...d, tiers: d.tiers.map((t) => (t.id === id ? { ...t, ...updates } : t)) }));
  };
  const deleteTier = (id) => {
    if (data.tiers.length === 1) return;
    const fallback = data.tiers.find((t) => t.id !== id).id;
    setData((d) => ({
      ...d,
      tiers: d.tiers.filter((t) => t.id !== id),
      guests: d.guests.map((g) => (g.tierId === id ? { ...g, tierId: fallback } : g)),
    }));
  };

  const addTable = () => {
    const id = newId('tb');
    const num = data.tables.length + 1;
    setData((d) => ({
      ...d,
      tables: [...d.tables, { id, name: `Table ${num}`, capacity: 8, shape: 'round', seats: Array(8).fill(null) }],
    }));
  };
  const updateTable = (id, updates) => {
    setData((d) => ({
      ...d,
      tables: d.tables.map((t) => {
        if (t.id !== id) return t;
        const updated = { ...t, ...updates };
        if (updates.capacity !== undefined && updates.capacity !== t.capacity) {
          updated.seats = padSeats(t.seats, updates.capacity);
        }
        return updated;
      }),
    }));
  };
  const deleteTable = (id) => {
    const table = data.tables.find((t) => t.id === id);
    const seatedCount = table ? table.seats.filter(Boolean).length : 0;
    setConfirmDialog({
      title: `Delete ${table?.name || 'this table'}?`,
      message: seatedCount > 0
        ? `${seatedCount} ${seatedCount === 1 ? 'person' : 'people'} seated here will be moved back to Unseated. Guests themselves won't be deleted.`
        : 'This empty table will be removed.',
      confirmLabel: 'Delete table',
      danger: true,
      onConfirm: () => {
        setData((d) => ({ ...d, tables: d.tables.filter((t) => t.id !== id) }));
      },
    });
  };

  // === Seating operations ===
  // Move attendee to a specific seat position; swap with whoever is there
  const moveSeat = (attendeeId, targetTableId, targetPosition) => {
    setData((d) => {
      const tables = d.tables.map((t) => ({ ...t, seats: padSeats(t.seats, t.capacity) }));

      let sourceTableIdx = -1, sourcePos = -1;
      for (let ti = 0; ti < tables.length; ti++) {
        const idx = tables[ti].seats.indexOf(attendeeId);
        if (idx !== -1) { sourceTableIdx = ti; sourcePos = idx; break; }
      }

      const targetTableIdx = tables.findIndex((t) => t.id === targetTableId);
      if (targetTableIdx === -1) return d;
      if (targetPosition < 0 || targetPosition >= tables[targetTableIdx].capacity) return d;
      if (sourceTableIdx === targetTableIdx && sourcePos === targetPosition) return d;

      const occupant = tables[targetTableIdx].seats[targetPosition];

      tables[targetTableIdx].seats[targetPosition] = attendeeId;
      if (sourceTableIdx !== -1) {
        tables[sourceTableIdx].seats[sourcePos] = (occupant && occupant !== attendeeId) ? occupant : null;
      }
      // If source was unseated and target was occupied, the occupant becomes unseated (dropped)

      return { ...d, tables };
    });
  };

  // Move attendee to first empty seat of a table (or unseat if tableId = null)
  const assignToTable = (attendeeId, tableId) => {
    setData((d) => {
      const tables = d.tables.map((t) => ({ ...t, seats: padSeats(t.seats, t.capacity) }));

      // Remove from current location
      tables.forEach((t) => {
        const idx = t.seats.indexOf(attendeeId);
        if (idx !== -1) t.seats[idx] = null;
      });

      if (!tableId) return { ...d, tables };

      const targetIdx = tables.findIndex((t) => t.id === tableId);
      if (targetIdx === -1) return { ...d, tables };

      const emptyIdx = tables[targetIdx].seats.indexOf(null);
      if (emptyIdx !== -1) tables[targetIdx].seats[emptyIdx] = attendeeId;

      return { ...d, tables };
    });
  };

  const unseat = (attendeeId) => assignToTable(attendeeId, null);

  // === Auto-seat by tags ===
  // Cluster unseated attendees onto tables using their tags (and side as a tiebreaker).
  // Respects currently-seated people (only moves unseated). Keeps parties together
  // (primary + plus-one + kids from the same guest always land at the same table).
  const autoSeatByTags = () => {
    setData((d) => {
      // Snapshot for undo — deep-copy tables so later mutations don't mutate the snapshot
      const snapshot = d.tables.map((t) => ({ ...t, seats: [...padSeats(t.seats, t.capacity)] }));

      // Who's already seated? Build an ID set from all current seats
      const seatedIds = new Set();
      d.tables.forEach((t) => t.seats.forEach((id) => { if (id) seatedIds.add(id); }));

      // Build attendee list (already filters to rsvp === 'yes')
      const allAttendees = getAllAttendees(d.guests);

      // Group unseated attendees into parties by guestId
      // A party = primary guest + their plus-one + their kids (all attending)
      const partiesMap = new Map(); // guestId → { attendees: [], primary: guest, tags, side }
      for (const a of allAttendees) {
        if (seatedIds.has(a.id)) continue;
        const primaryId = a.guestId;
        if (!partiesMap.has(primaryId)) {
          const primary = d.guests.find((g) => g.id === primaryId);
          if (!primary) continue;
          partiesMap.set(primaryId, {
            primary,
            attendees: [],
            primaryTag: (primary.tags && primary.tags[0]) || null,
            side: primary.side || null,
          });
        }
        partiesMap.get(primaryId).attendees.push(a);
      }
      const parties = Array.from(partiesMap.values()).filter((p) => p.attendees.length > 0);

      if (parties.length === 0) {
        // Nothing to do — keep snapshot null so no undo banner appears
        return d;
      }

      // Group parties by primary tag (bucket for "no tag")
      const UNTAGGED = '__untagged__';
      const tagGroups = {};
      for (const party of parties) {
        const key = party.primaryTag || UNTAGGED;
        if (!tagGroups[key]) tagGroups[key] = [];
        tagGroups[key].push(party);
      }

      // Process tag groups in order of total headcount (largest first — they're hardest to place)
      const sortedTagGroups = Object.entries(tagGroups).sort(([, a], [, b]) => {
        const sizeA = a.reduce((s, p) => s + p.attendees.length, 0);
        const sizeB = b.reduce((s, p) => s + p.attendees.length, 0);
        return sizeB - sizeA;
      });

      // Mutable copy of tables for our work — normalize seat arrays so all operations are safe
      const newTables = d.tables.map((t) => ({ ...t, seats: [...padSeats(t.seats, t.capacity)] }));
      const openSeatCount = (t) => t.seats.filter((s) => !s).length;

      // Score a table for placing a party with this tag + majority side
      const scoreTable = (table, tagKey, majoritySide) => {
        if (openSeatCount(table) < 1) return -Infinity;
        const seatedHere = table.seats
          .filter(Boolean)
          .map((id) => allAttendees.find((a) => a.id === id))
          .filter(Boolean);

        let score = 0;
        // Tag match: +3 per same-tag person already seated
        if (tagKey && tagKey !== UNTAGGED) {
          for (const a of seatedHere) {
            if ((a.tags || []).includes(tagKey)) score += 3;
          }
        }
        // Side match: +0.5 per same-side primary
        if (majoritySide) {
          for (const a of seatedHere) {
            const primary = d.guests.find((g) => g.id === a.guestId);
            if (primary && primary.side === majoritySide) score += 0.5;
          }
        }
        // Slight bonus for empty tables so they get used (but tag affinity wins)
        if (seatedHere.length === 0) score += 0.3;
        // Tiny nudge for tables that have more open seats (prefer to keep groups together)
        score += openSeatCount(table) * 0.01;
        return score;
      };

      let seatedCount = 0;
      let skippedCount = 0;

      for (const [tagKey, partiesInGroup] of sortedTagGroups) {
        // Determine this group's majority side (weighted by attendee count)
        const sideVotes = { a: 0, b: 0 };
        for (const p of partiesInGroup) {
          if (p.side === 'a' || p.side === 'b') sideVotes[p.side] += p.attendees.length;
        }
        const majoritySide = sideVotes.a > sideVotes.b ? 'a'
          : sideVotes.b > sideVotes.a ? 'b'
          : null;

        // Place larger parties first (harder to fit)
        const sortedParties = [...partiesInGroup].sort((a, b) => b.attendees.length - a.attendees.length);

        for (const party of sortedParties) {
          const size = party.attendees.length;

          // Find best table that can fit the whole party
          const scored = newTables
            .map((t) => ({ t, score: scoreTable(t, tagKey, majoritySide), open: openSeatCount(t) }))
            .filter((x) => x.open >= size && x.score > -Infinity)
            .sort((a, b) => b.score - a.score);

          if (scored.length === 0) {
            // No table has room for the whole party.
            // Fallback: if party is larger than ANY table's open capacity, split across
            // tables (plus-one and kids stay with primary when possible — primary goes first).
            let remaining = [...party.attendees];
            // Primary first if present, so the primary at least gets seated
            const primaryIdx = remaining.findIndex((a) => a.id === party.primary.id);
            if (primaryIdx > 0) {
              const [prim] = remaining.splice(primaryIdx, 1);
              remaining.unshift(prim);
            }
            while (remaining.length > 0) {
              const scoredAny = newTables
                .map((t) => ({ t, score: scoreTable(t, tagKey, majoritySide), open: openSeatCount(t) }))
                .filter((x) => x.open >= 1)
                .sort((a, b) => b.score - a.score);
              if (scoredAny.length === 0) {
                skippedCount += remaining.length;
                break;
              }
              const targetT = scoredAny[0].t;
              const room = openSeatCount(targetT);
              const toPlace = remaining.splice(0, room);
              for (const att of toPlace) {
                const emptyIdx = targetT.seats.findIndex((s) => !s);
                if (emptyIdx !== -1) {
                  targetT.seats[emptyIdx] = att.id;
                  seatedCount += 1;
                }
              }
            }
            continue;
          }

          // Seat the whole party at the best-scoring table
          const chosen = scored[0].t;
          for (const att of party.attendees) {
            const emptyIdx = chosen.seats.findIndex((s) => !s);
            if (emptyIdx !== -1) {
              chosen.seats[emptyIdx] = att.id;
              seatedCount += 1;
            } else {
              skippedCount += 1;
            }
          }
        }
      }

      // Stash the result so the banner + undo can appear
      setAutoSeatResult({
        seated: seatedCount,
        skipped: skippedCount,
        snapshot,
        at: Date.now(),
      });

      return { ...d, tables: newTables };
    });
  };

  const undoAutoSeat = () => {
    if (!autoSeatResult) return;
    const snap = autoSeatResult.snapshot;
    setData((d) => ({ ...d, tables: snap }));
    setAutoSeatResult(null);
  };

  const dismissAutoSeatBanner = () => setAutoSeatResult(null);

  const importNames = (text, tierId) => {
    const names = text.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    const newGuests = names.map((name) => ({ ...blankGuest(tierId), id: newId('g'), name }));
    setData((d) => ({ ...d, guests: [...d.guests, ...newGuests] }));
    setShowImport(null);
  };

  // ====== Import guests from a CSV with column mapping ======
  // mappings: array same length as headers, each entry is the target field key (or '' to skip)
  // dataRows: array of row arrays (the rows AFTER the header row)
  // defaultTierId: which wave to assign rows to that don't specify one (or whose tier name doesn't match)
  // Returns the count of guests successfully created.
  const importGuestsFromCSV = ({ mappings, headers, dataRows, defaultTierId }) => {
    const sideA = data.settings.sideALabel;
    const sideB = data.settings.sideBLabel;

    // Build a tier-name lookup to support "Wave" column matching
    const tierByName = new Map();
    data.tiers.forEach((t) => tierByName.set(t.name.toLowerCase(), t.id));

    let createdTiers = []; // tiers we'll auto-create as we discover unknown wave names

    const newGuests = [];
    let imported = 0;
    let skipped = 0;

    for (const row of dataRows) {
      // Build a target object first by walking each column's mapping
      const fields = {};
      headers.forEach((_, ci) => {
        const target = mappings[ci];
        if (!target) return;
        const cell = (row[ci] ?? '').trim();
        if (!cell) return;
        fields[target] = cell;
      });

      // Skip rows with no name — name is required
      if (!fields.name) {
        skipped += 1;
        continue;
      }

      // Resolve tier: try the row's tier value first, fall back to default
      let tierId = defaultTierId;
      if (fields.tier) {
        const found = tierByName.get(fields.tier.toLowerCase());
        if (found) {
          tierId = found;
        } else {
          // Auto-create a new tier with this name if we haven't already
          const existing = createdTiers.find((t) => t.name.toLowerCase() === fields.tier.toLowerCase());
          if (existing) {
            tierId = existing.id;
          } else {
            const newTier = { id: newId('t'), name: fields.tier, invited: false };
            createdTiers.push(newTier);
            tierByName.set(fields.tier.toLowerCase(), newTier.id);
            tierId = newTier.id;
          }
        }
      }

      // Build the guest object
      const guest = blankGuest(tierId);
      guest.id = newId('g');
      guest.name = fields.name;
      if (fields.formalSalutation) guest.formalSalutation = fields.formalSalutation;
      if (fields.email) guest.email = fields.email;
      if (fields.phone) guest.phone = fields.phone;
      if (fields.street) guest.address.street = fields.street;
      if (fields.city) guest.address.city = fields.city;
      if (fields.state) guest.address.state = fields.state;
      if (fields.zip) guest.address.zip = fields.zip;
      if (fields.rsvp) {
        const r = normalizeRsvp(fields.rsvp);
        guest.rsvp = r;
        if (r !== 'pending') guest.rsvpUpdatedAt = new Date().toISOString();
      }
      if (fields.side) guest.side = normalizeSide(fields.side, sideA, sideB);
      if (fields.meal) guest.meal = fields.meal;
      if (fields.tags) {
        guest.tags = fields.tags.split(/[;,]/).map((t) => t.trim()).filter(Boolean);
      }
      if (fields.dietary) guest.dietary = fields.dietary;
      if (fields.accessibility) guest.accessibility = fields.accessibility;
      if (fields.notes) guest.notes = fields.notes;
      if (fields.weddingPartyRole) guest.weddingPartyRole = fields.weddingPartyRole;
      if (fields.songRequest) guest.songRequest = fields.songRequest;
      if (fields.gift) guest.gift = fields.gift;
      if (fields.plusOneAllowed !== undefined) {
        const yn = normalizeYesNo(fields.plusOneAllowed);
        if (yn !== null) guest.plusOne.allowed = yn;
      }
      if (fields.plusOneName) {
        guest.plusOne.allowed = true;
        guest.plusOne.name = fields.plusOneName;
      }
      if (fields.accommodationNeeded !== undefined) {
        const yn = normalizeYesNo(fields.accommodationNeeded);
        if (yn !== null) guest.accommodationNeeded = yn;
      }
      if (fields.arrivalDate) guest.arrivalDate = normalizeDate(fields.arrivalDate);
      if (fields.departureDate) guest.departureDate = normalizeDate(fields.departureDate);

      newGuests.push(guest);
      imported += 1;
    }

    // Collect any new tags so the tag picker knows about them
    const allNewTags = new Set();
    newGuests.forEach((g) => (g.tags || []).forEach((t) => allNewTags.add(t)));

    setData((d) => {
      const mergedTags = Array.from(new Set([...(d.savedTags || []), ...allNewTags]));
      return {
        ...d,
        guests: [...d.guests, ...newGuests],
        tiers: createdTiers.length > 0 ? [...d.tiers, ...createdTiers] : d.tiers,
        savedTags: mergedTags,
      };
    });

    return { imported, skipped, createdTiers: createdTiers.length };
  };

  const cycleRsvp = (guestId) => {
    const order = ['pending', 'yes', 'no'];
    setData((d) => ({
      ...d,
      guests: d.guests.map((g) => {
        if (g.id !== guestId) return g;
        const nextRsvp = order[(order.indexOf(g.rsvp) + 1) % 3];
        return { ...g, rsvp: nextRsvp, rsvpUpdatedAt: new Date().toISOString() };
      }),
    }));
  };

  const quickAdd = (name, tierId) => {
    if (!name.trim()) return;
    setData((d) => ({
      ...d,
      guests: [...d.guests, { ...blankGuest(tierId), id: newId('g'), name: name.trim() }],
    }));
  };

  // Adds a guest from the swipe view (photo included, returns the new ID so swipe can undo)
  const addGuestFromSwipe = (guest) => {
    const newGuest = { ...blankGuest(guest.tierId), ...guest, id: newId('g') };
    setData((d) => ({ ...d, guests: [...d.guests, newGuest] }));
    return newGuest.id;
  };

  const resetAll = () => {
    setConfirmDialog({
      title: 'Reset everything?',
      message: 'This will erase your entire guest list, all tables and seating, invitation tracking, and wedding settings. This cannot be undone.',
      confirmLabel: 'Yes, reset everything',
      danger: true,
      onConfirm: () => {
        setData(DEFAULT_DATA);
        setExpanded({ t1: true });
        clearSelection();
      },
    });
  };

  const loadSampleData = () => {
    const doLoad = () => {
      const sample = buildSampleData();
      setData(sample);
      const exp = {};
      sample.tiers.forEach((t, i) => (exp[t.id] = i < 2));
      setExpanded(exp);
      clearSelection();
    };
    if (data.guests.length > 0) {
      setConfirmDialog({
        title: 'Replace current data with sample?',
        message: `This will replace your current ${data.guests.length} ${data.guests.length === 1 ? 'guest' : 'guests'} and ${data.tables.length} ${data.tables.length === 1 ? 'table' : 'tables'} with the demo dataset.`,
        confirmLabel: 'Replace with sample',
        danger: true,
        onConfirm: doLoad,
      });
    } else {
      doLoad();
    }
  };

  const exportCSV = () => {
    const headers = [
      'Name', 'Formal salutation', 'Wedding party role', 'Wave', 'RSVP', 'Side', 'Meal', 'Kids',
      'Plus-one allowed', 'Plus-one name', 'Plus-one RSVP', 'Plus-one meal',
      'Email', 'Phone', 'Street', 'City', 'State', 'Zip',
      'Tags', 'Dietary', 'Accessibility', 'Notes', 'Song request',
      'Save-the-date sent', 'Invite sent', 'Thank-you sent', 'Gift',
      'Accommodation needed', 'Arrival', 'Departure', 'Table',
    ];
    const sideLabel = (s) => s === 'a' ? data.settings.sideALabel : s === 'b' ? data.settings.sideBLabel : '';
    const tableForGuest = (g) => {
      const tid = seatedAt.get(g.id);
      return tid ? data.tables.find((t) => t.id === tid)?.name || '' : '';
    };
    const rows = data.guests.map((g) => {
      const tier = data.tiers.find((t) => t.id === g.tierId);
      return [
        g.name, g.formalSalutation || '', g.weddingPartyRole || '',
        tier?.name || '', g.rsvp, sideLabel(g.side), g.meal || '', g.kids?.length || 0,
        g.plusOne?.allowed ? 'Yes' : 'No', g.plusOne?.name || '', g.plusOne?.rsvp || '', g.plusOne?.meal || '',
        g.email || '', g.phone || '',
        g.address?.street || '', g.address?.city || '', g.address?.state || '', g.address?.zip || '',
        (g.tags || []).join('; '), g.dietary || '', g.accessibility || '', g.notes || '', g.songRequest || '',
        g.invitationStatus?.saveTheDateSent ? 'Yes' : 'No',
        g.invitationStatus?.inviteSent ? 'Yes' : 'No',
        g.invitationStatus?.thankYouSent ? 'Yes' : 'No',
        g.gift || '',
        g.accommodationNeeded ? 'Yes' : 'No', g.arrivalDate || '', g.departureDate || '',
        tableForGuest(g),
      ];
    });
    const csv = [headers, ...rows]
      .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `wedding-guests-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!loaded) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-6" style={{ background: '#faf6ee' }}>
        <RingLoader />
        <div className="text-stone-500 italic" style={{ fontFamily: 'Georgia, serif' }}>
          Setting the table…
        </div>
      </div>
    );
  }

  const guestProgress = Math.min(100, (stats.totalAttending / Math.max(1, data.settings.guestGoal)) * 100);
  const projectedProgress = Math.min(100, (stats.projected / Math.max(1, data.settings.guestGoal)) * 100);
  const budgetProgress = Math.min(100, (stats.cost / Math.max(1, data.settings.budgetGoal)) * 100);
  const overBudget = stats.cost > data.settings.budgetGoal;
  const inviteProgress = data.guests.length === 0 ? 0 : (stats.invitedCount / data.guests.length) * 100;
  const seatedCount = Array.from(seatedAt.keys()).filter((id) => attendeeMap.has(id)).length;
  const unseatedAttendees = attendees.filter((a) => !seatedAt.has(a.id));
  const totalCapacity = data.tables.reduce((s, t) => s + t.capacity, 0);

  return (
    <ThemeContext.Provider value={theme}>
    <DragContext.Provider value={{ draggingId, setDraggingId }}>
    <div className="min-h-screen pb-32" style={{ background: '#faf6ee', fontFamily: 'ui-sans-serif, system-ui, sans-serif' }}>
      <div className="relative overflow-hidden border-b" style={{ borderColor: '#e8dec9', background: 'linear-gradient(180deg, #f5ede0 0%, #faf6ee 100%)' }}>
        <div className="max-w-6xl mx-auto px-6 pt-10 pb-8">
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-3 flex-1 min-w-[280px]">
              <CoupleAvatar
                photo={data.settings.couplePhoto}
                onChange={(photo) => setData((d) => ({ ...d, settings: { ...d.settings, couplePhoto: photo } }))}
              />
              <div className="flex-1">
                <EditableText value={data.settings.coupleNames}
                  onChange={(v) => setData((d) => ({ ...d, settings: { ...d.settings, coupleNames: v } }))}
                  className="text-3xl md:text-4xl text-stone-800 w-full"
                  style={{ fontFamily: 'Georgia, "Times New Roman", serif', fontStyle: 'italic' }}
                  pencilSize={18} />
                {composeDateDisplay(data.settings) ? (
                  <div className="text-sm text-stone-500 mt-1">{composeDateDisplay(data.settings)}</div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowSettings(true)}
                    className="text-sm text-stone-400 italic mt-1 hover:text-stone-600 transition"
                    style={{ fontFamily: 'Georgia, serif' }}
                  >
                    add a date and location →
                  </button>
                )}
              </div>
            </div>
            <button onClick={() => setShowSettings(true)}
              className="flex items-center gap-2 px-4 py-2.5 rounded-full border transition hover:shadow-sm shrink-0"
              style={{ borderColor: '#d6c8ad', color: theme.accent, background: 'white' }}>
              <SettingsIcon size={20} />
              <span className="text-sm font-medium">Settings</span>
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-6 mt-8">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard label="Attending" big={`${stats.totalAttending}`}
            sub={`of ${data.settings.guestGoal} goal`} progress={guestProgress}
            icon={<Users size={20} />} barColor={theme.accent} trackColor={withAlpha(theme.accent, 0.15)} />
          <StatCard label="Projected" big={`~${stats.projected}`}
            sub={`assuming ${data.settings.expectedAttendanceRate}% pending yes`}
            progress={projectedProgress} icon={<TrendingUp size={20} />}
            barColor="#c8a890" trackColor="#f1e3d8" />
          <StatCard label="Estimated cost" big={fmtUSD(stats.cost)}
            sub={overBudget ? `over by ${fmtUSD(stats.cost - data.settings.budgetGoal)}` : `of ${fmtUSD(data.settings.budgetGoal)}`}
            progress={budgetProgress} icon={<span className="font-serif text-base">$</span>}
            barColor={overBudget ? '#b85450' : '#b89968'} trackColor={overBudget ? '#f3dcd9' : '#f0e8d6'} />
          <StatCard label={view === 'seating' ? 'Seated' : 'Invitations sent'}
            big={view === 'seating' ? `${seatedCount}` : `${stats.invitedCount}`}
            sub={view === 'seating' ? `of ${attendees.length} confirmed` : `of ${data.guests.length} guests`}
            progress={view === 'seating' ? (attendees.length ? (seatedCount / attendees.length) * 100 : 0) : inviteProgress}
            icon={view === 'seating' ? <Armchair size={20} /> : <Send size={20} />}
            barColor="#8a7fa0" trackColor="#ebe5f0" />
        </div>
      </div>

      <CountdownBanner
        weddingDateISO={data.settings.weddingDateISO}
        rsvpDeadline={data.settings.rsvpDeadline}
        pendingCount={stats.pending}
      />

      {(stats.sideA > 0 || stats.sideB > 0) && (
        <div className="max-w-6xl mx-auto px-6 mt-4">
          <div className="bg-white rounded-xl p-3 border flex items-center gap-4 text-sm" style={{ borderColor: '#ece2cd' }}>
            <span className="text-xs uppercase tracking-widest text-stone-500">Side balance</span>
            <SideBar labelA={data.settings.sideALabel} labelB={data.settings.sideBLabel}
              countA={stats.sideA} countB={stats.sideB} colorA={theme.sideA} colorB={theme.sideB} />
          </div>
        </div>
      )}

      <div className="max-w-6xl mx-auto px-6 mt-8 border-b" style={{ borderColor: '#e8dec9' }}>
        <div className="flex items-center gap-6 flex-wrap">
          <TabButton active={view === 'list'} onClick={() => setView('list')}>
            <Users size={20} /> Guest List
          </TabButton>
          <TabButton active={view === 'seating'} onClick={() => setView('seating')}>
            <Armchair size={20} /> Seating Chart
            {data.tables.length > 0 && (
              <span className="text-xs px-2 py-0.5 rounded-full ml-1" style={{ background: '#f0e8d6', color: '#7a6c52' }}>
                {data.tables.length}
              </span>
            )}
          </TabButton>
          <TabButton active={view === 'swipe'} onClick={() => setView('swipe')}>
            <Sparkles size={20} /> Swipe to invite
          </TabButton>
        </div>
      </div>

      {view === 'list' && (
        <GuestListView
          data={data} mealCounts={mealCounts} waveBreakdown={waveBreakdown}
          allTags={allTags} search={search} setSearch={setSearch}
          filterRsvp={filterRsvp} setFilterRsvp={setFilterRsvp}
          filterSide={filterSide} setFilterSide={setFilterSide}
          filterTag={filterTag} setFilterTag={setFilterTag}
          sortBy={sortBy} setSortBy={setSortBy}
          expanded={expanded} setExpanded={setExpanded}
          tierStats={tierStats} guestMatches={guestMatches} sortGuests={sortGuests}
          quickAdd={quickAdd} setEditingGuest={setEditingGuest} setShowImport={setShowImport}
          updateTier={updateTier} deleteTier={deleteTier} addTier={addTier}
          deleteGuest={deleteGuest} cycleRsvp={cycleRsvp} moveGuest={moveGuest}
          exportCSV={exportCSV}
          openCsvImport={() => setShowCsvImport(true)}
          selectedIds={selectedIds} toggleSelect={toggleSelect}
          selectMany={selectMany} deselectMany={deselectMany}
        />
      )}
      {view === 'seating' && (
        <SeatingView
          tables={data.tables} attendees={attendees} attendeeMap={attendeeMap}
          seatedAt={seatedAt} unseatedAttendees={unseatedAttendees}
          totalCapacity={totalCapacity} seatedCount={seatedCount}
          addTable={addTable} updateTable={updateTable} deleteTable={deleteTable}
          assignToTable={assignToTable} moveSeat={moveSeat} unseat={unseat}
          autoSeatByTags={autoSeatByTags} autoSeatResult={autoSeatResult}
          undoAutoSeat={undoAutoSeat} dismissAutoSeatBanner={dismissAutoSeatBanner}
        />
      )}
      {view === 'swipe' && (
        <SwipeView
          tiers={data.tiers}
          savedTags={allTags}
          onInvite={addGuestFromSwipe}
          onSaveTag={saveTag}
        />
      )}

      <div className="max-w-6xl mx-auto px-6 mt-12 flex justify-end">
        <button onClick={resetAll} className="text-xs text-stone-400 hover:text-red-600 transition flex items-center gap-1.5">
          <RotateCcw size={14} /> Reset everything
        </button>
      </div>

      {selectedIds.size > 0 && (
        <BulkActionBar count={selectedIds.size}
          tiers={data.tiers} allTags={allTags}
          onSetRsvp={bulkSetRsvp} onMoveToWave={bulkMoveToWave}
          onAddTag={bulkAddTag} onMarkInvited={bulkMarkInvited}
          onDelete={bulkDelete} onClear={clearSelection} />
      )}

      {editingGuest && (
        <GuestModal guest={editingGuest} tiers={data.tiers} settings={data.settings}
          existingTags={allTags} onSaveTag={saveTag}
          onSave={updateGuest} onClose={() => setEditingGuest(null)} />
      )}
      {showImport && (
        <ImportModal tier={data.tiers.find((t) => t.id === showImport)}
          onImport={(text) => importNames(text, showImport)}
          onClose={() => setShowImport(null)} />
      )}
      {showCsvImport && (
        <CsvImportModal
          tiers={data.tiers}
          onImport={importGuestsFromCSV}
          onClose={() => setShowCsvImport(false)} />
      )}
      {showSettings && (
        <SettingsModal
          settings={data.settings}
          onSave={(newSettings) => {
            // Detect meal renames (same id, different name) and migrate guest references
            const oldMeals = data.settings.mealOptions || [];
            const newMeals = newSettings.mealOptions || [];
            const renames = {};
            newMeals.forEach((newM) => {
              const oldM = oldMeals.find((o) => o.id === newM.id);
              if (oldM && oldM.name !== newM.name) renames[oldM.name] = newM.name;
            });
            const hasRenames = Object.keys(renames).length > 0;
            setData((d) => ({
              ...d,
              settings: newSettings,
              guests: hasRenames ? d.guests.map((g) => ({
                ...g,
                meal: renames[g.meal] || g.meal,
                plusOne: g.plusOne ? {
                  ...g.plusOne,
                  meal: renames[g.plusOne.meal] || g.plusOne.meal,
                } : g.plusOne,
              })) : d.guests,
            }));
          }}
          onLoadSample={() => { loadSampleData(); setShowSettings(false); }}
          onClose={() => setShowSettings(false)} />
      )}
      {confirmDialog && (
        <ConfirmDialog
          {...confirmDialog}
          onCancel={() => setConfirmDialog(null)}
          onConfirm={() => {
            confirmDialog.onConfirm();
            setConfirmDialog(null);
          }}
        />
      )}
    </div>
    </DragContext.Provider>
    </ThemeContext.Provider>
  );
}

function EditableText({ value, onChange, placeholder, className, style, pencilSize = 14 }) {
  return (
    <span className="inline-flex items-center gap-1.5 group w-full">
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder}
        className={`bg-transparent border-b border-dotted border-stone-300 hover:border-stone-500 focus:border-solid focus:border-stone-700 outline-none px-0.5 transition-colors ${className || ''}`}
        style={style} />
      <Edit3 size={pencilSize} className="text-stone-300 group-hover:text-stone-600 transition shrink-0" />
    </span>
  );
}

function ConfirmDialog({ title, message, confirmLabel = 'Confirm', danger = false, onConfirm, onCancel }) {
  const theme = useTheme();
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onCancel();
      if (e.key === 'Enter') onConfirm();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onConfirm, onCancel]);

  const confirmStyle = danger
    ? { background: '#b85450', color: 'white' }
    : { background: theme.accent, color: theme.accentText };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4"
      style={{ background: 'rgba(40, 30, 20, 0.5)' }}
      onClick={onCancel}
    >
      <div
        className="bg-white rounded-2xl w-full max-w-md shadow-2xl border overflow-hidden"
        style={{ borderColor: '#e8dec9' }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="p-5">
          <div className="flex items-start gap-3">
            {danger && (
              <div className="w-10 h-10 rounded-full flex items-center justify-center shrink-0"
                style={{ background: '#fdecea' }}>
                <AlertCircle size={22} style={{ color: '#b85450' }} />
              </div>
            )}
            <div className="flex-1">
              <h3 className="text-lg text-stone-800 mb-2" style={{ fontFamily: 'Georgia, serif' }}>
                {title}
              </h3>
              <p className="text-sm text-stone-600 leading-relaxed">{message}</p>
            </div>
          </div>
        </div>
        <div className="px-5 py-3 bg-stone-50 flex justify-end gap-2 border-t" style={{ borderColor: '#f3ebd9' }}>
          <button
            onClick={onCancel}
            className="px-4 py-2 rounded-lg text-stone-700 hover:bg-white transition text-sm font-medium"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            autoFocus
            className="px-5 py-2 rounded-lg text-sm font-medium transition hover:opacity-90"
            style={confirmStyle}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

function GuestListView({
  data, mealCounts, waveBreakdown, allTags,
  search, setSearch, filterRsvp, setFilterRsvp, filterSide, setFilterSide,
  filterTag, setFilterTag, sortBy, setSortBy,
  expanded, setExpanded, tierStats, guestMatches, sortGuests,
  quickAdd, setEditingGuest, setShowImport, updateTier, deleteTier, addTier,
  deleteGuest, cycleRsvp, moveGuest, exportCSV, openCsvImport,
  selectedIds, toggleSelect, selectMany, deselectMany,
}) {
  const theme = useTheme();
  return (
    <>
      <div className="max-w-6xl mx-auto px-6 mt-6 grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ChartCard title="Meal preferences" subtitle="Confirmed yes RSVPs only — share with your caterer">
          {mealCounts.length === 0 ? (
            <EmptyChart message="Meal counts will appear as guests RSVP" />
          ) : (
            <ResponsiveContainer width="100%" height={Math.max(180, mealCounts.length * 36)}>
              <BarChart data={mealCounts} layout="vertical" margin={{ top: 8, right: 32, left: 0, bottom: 8 }}>
                <CartesianGrid horizontal={false} strokeDasharray="2 4" stroke="#ece2cd" />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#8a8580' }} stroke="#d6c8ad" />
                <YAxis type="category" dataKey="name" tick={{ fontSize: 12, fill: '#5a4f3a' }} width={90} stroke="#d6c8ad" />
                <Tooltip cursor={{ fill: '#f5ede0' }} contentStyle={{ background: '#fff', border: '1px solid #e8dec9', borderRadius: 8, fontSize: 12 }} />
                <Bar dataKey="value" radius={[0, 6, 6, 0]} label={{ position: 'right', fill: '#5a4f3a', fontSize: 12 }}>
                  {mealCounts.map((m) => <Cell key={m.name} fill={mealColorOf(m.name, theme.mealOptions)} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </ChartCard>
        <ChartCard title="RSVPs by wave" subtitle="Each bar shows the proportion of yes / pending / no">
          <WaveProgressList waves={waveBreakdown} />
        </ChartCard>
      </div>

      <div className="max-w-6xl mx-auto px-6 mt-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ChartCard title="Guests by state" subtitle="Who's local vs. flying in">
          <GuestsByStateChart guests={data.guests} />
        </ChartCard>
        <ChartCard title="Still waiting on" subtitle="Pending RSVPs — ranked by most overdue">
          <StillWaitingOn
            guests={data.guests}
            rsvpDeadline={data.settings.rsvpDeadline}
            coupleNames={data.settings.coupleNames}
            weddingDate={composeDateDisplay(data.settings)}
          />
        </ChartCard>
      </div>

      <div className="max-w-6xl mx-auto px-6 mt-4">
        <ChartCard title="RSVP activity over time" subtitle="How responses are rolling in day by day">
          <RsvpActivityChart guests={data.guests} rsvpDeadline={data.settings.rsvpDeadline} />
        </ChartCard>
      </div>

      <div className="max-w-6xl mx-auto px-6 mt-6">
        <div className="flex items-center justify-between flex-wrap gap-3 mb-3">
          <div>
            <h2 className="text-xl text-stone-800" style={{ fontFamily: 'Georgia, serif' }}>Guest Waves</h2>
            <p className="text-sm text-stone-500 mt-0.5">{data.guests.length} guests · {data.tiers.length} waves</p>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={openCsvImport}
              className="flex items-center gap-2 text-sm px-3 py-2 rounded-full border transition hover:shadow-sm"
              style={{ borderColor: '#d6c8ad', color: theme.accent, background: 'white' }}>
              <Upload size={20} /> Import CSV
            </button>
            <button onClick={exportCSV} disabled={data.guests.length === 0}
              className="flex items-center gap-2 text-sm px-3 py-2 rounded-full border transition hover:shadow-sm disabled:opacity-40 disabled:cursor-not-allowed"
              style={{ borderColor: '#d6c8ad', color: theme.accent, background: 'white' }}>
              <Download size={20} /> Export CSV
            </button>
            <button onClick={addTier}
              className="flex items-center gap-2 text-sm px-3 py-2 rounded-full border transition hover:shadow-sm"
              style={{ borderColor: '#d6c8ad', color: theme.accent, background: 'white' }}>
              <Plus size={20} /> New wave
            </button>
          </div>
        </div>

        <div className="bg-white rounded-2xl border p-3 flex items-center gap-2 flex-wrap" style={{ borderColor: '#ece2cd' }}>
          <div className="flex items-center gap-2 flex-1 min-w-[200px]">
            <Search size={20} className="text-stone-400" />
            <input value={search} onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name or email…"
              className="bg-transparent border-none outline-none text-sm flex-1 text-stone-800 placeholder:text-stone-400" />
          </div>
          <div className="flex items-center gap-1 flex-wrap">
            <FilterChip active={filterRsvp === 'all'} onClick={() => setFilterRsvp('all')}>All</FilterChip>
            <FilterChip active={filterRsvp === 'yes'} onClick={() => setFilterRsvp('yes')} dotColor={RSVP_YES}>Yes</FilterChip>
            <FilterChip active={filterRsvp === 'pending'} onClick={() => setFilterRsvp('pending')} dotColor={RSVP_PENDING}>Pending</FilterChip>
            <FilterChip active={filterRsvp === 'no'} onClick={() => setFilterRsvp('no')} dotColor={RSVP_NO}>No</FilterChip>
            <span className="w-px h-5 bg-stone-200 mx-1" />
            <FilterChip active={filterSide === 'all'} onClick={() => setFilterSide('all')}>Both sides</FilterChip>
            <FilterChip active={filterSide === 'a'} onClick={() => setFilterSide('a')} dotColor={theme.sideA}>{data.settings.sideALabel}</FilterChip>
            <FilterChip active={filterSide === 'b'} onClick={() => setFilterSide('b')} dotColor={theme.sideB}>{data.settings.sideBLabel}</FilterChip>
            {allTags.length > 0 && (
              <>
                <span className="w-px h-5 bg-stone-200 mx-1" />
                <select value={filterTag} onChange={(e) => setFilterTag(e.target.value)}
                  className="text-xs bg-white border rounded-full px-3 py-1.5 text-stone-600 outline-none focus:border-stone-400 cursor-pointer"
                  style={{ borderColor: filterTag ? theme.accent : '#e1d4b3' }}>
                  <option value="">All tags</option>
                  {allTags.map((t) => <option key={t} value={t}>#{t}</option>)}
                </select>
              </>
            )}
            <span className="w-px h-5 bg-stone-200 mx-1" />
            <select value={sortBy} onChange={(e) => setSortBy(e.target.value)}
              className="text-xs bg-white border rounded-full px-3 py-1.5 text-stone-600 outline-none focus:border-stone-400 cursor-pointer"
              style={{ borderColor: '#e1d4b3' }}>
              <option value="added">Sort: Added</option>
              <option value="name">Sort: Name</option>
              <option value="rsvp">Sort: RSVP</option>
            </select>
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-6 mt-4 space-y-4">
        {data.tiers.map((tier) => {
          const ts = tierStats(tier.id);
          const isOpen = !!expanded[tier.id];
          const allTierGuests = data.guests.filter((g) => g.tierId === tier.id);
          const filtered = sortGuests(allTierGuests.filter(guestMatches));
          const hiddenCount = allTierGuests.length - filtered.length;
          const visibleIds = filtered.map((g) => g.id);
          const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.has(id));
          const someVisibleSelected = visibleIds.some((id) => selectedIds.has(id));

          return (
            <div key={tier.id} className="bg-white rounded-2xl border overflow-hidden transition"
              style={{ borderColor: tier.invited ? withAlpha(theme.accent, 0.4) : '#ece2cd' }}>
              <div className="px-5 py-4 flex items-center gap-3 flex-wrap"
                style={{ background: tier.invited ? withAlpha(theme.accent, 0.06) : '#fbf7ee' }}>
                {visibleIds.length > 0 && (
                  <button onClick={() => allVisibleSelected ? deselectMany(visibleIds) : selectMany(visibleIds)}
                    className="text-stone-500 hover:text-stone-800 transition">
                    {allVisibleSelected
                      ? <CheckSquare size={20} style={{ color: theme.accent }} />
                      : someVisibleSelected
                        ? <CheckSquare size={20} className="text-stone-400" />
                        : <Square size={20} />}
                  </button>
                )}
                <button onClick={() => setExpanded((e) => ({ ...e, [tier.id]: !e[tier.id] }))}
                  className="text-stone-500 hover:text-stone-800 transition">
                  {isOpen ? <ChevronDown size={22} /> : <ChevronRight size={22} />}
                </button>
                <EditableText value={tier.name} onChange={(v) => updateTier(tier.id, { name: v })}
                  className="text-stone-800 flex-1 min-w-[200px]"
                  style={{ fontFamily: 'Georgia, serif', fontSize: '17px' }} pencilSize={16} />
                <div className="flex items-center gap-2 text-xs">
                  <span className="px-2.5 py-1 rounded-full" style={{ background: '#f0e8d6', color: '#7a6c52' }}>
                    {ts.attending} attending
                  </span>
                  <span className="text-stone-400">·</span>
                  <span className="text-stone-500">{ts.yes} yes · {ts.no} no · {ts.pending} pending</span>
                </div>
                <button onClick={() => updateTier(tier.id, { invited: !tier.invited })}
                  className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full border transition"
                  style={tier.invited
                    ? { background: theme.accent, color: theme.accentText, borderColor: theme.accent }
                    : { background: 'white', color: theme.accent, borderColor: '#d6c8ad' }}>
                  {tier.invited ? <MailCheck size={20} /> : <Mail size={20} />}
                  {tier.invited ? 'Invited' : 'Mark invited'}
                </button>
                {data.tiers.length > 1 && (
                  <button onClick={() => deleteTier(tier.id)}
                    className="text-stone-400 hover:text-red-600 transition p-1">
                    <Trash2 size={20} />
                  </button>
                )}
              </div>

              {isOpen && (
                <div className="px-5 py-4">
                  <QuickAddInput onAdd={(name) => quickAdd(name, tier.id)} />
                  <div className="flex items-center gap-2 mt-2 mb-3 flex-wrap">
                    <button onClick={() => setEditingGuest(blankGuest(tier.id))}
                      className="flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-full transition hover:opacity-90"
                      style={{ background: theme.accent, color: theme.accentText }}>
                      <Plus size={20} /> Add with details
                    </button>
                    <button onClick={() => setShowImport(tier.id)}
                      className="flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-full border transition hover:bg-stone-50"
                      style={{ borderColor: '#d6c8ad', color: '#7a6c52' }}>
                      <Upload size={20} /> Paste a list
                    </button>
                    {hiddenCount > 0 && (
                      <span className="text-xs text-stone-500 italic ml-2">{hiddenCount} hidden by filters</span>
                    )}
                  </div>
                  {filtered.length === 0 ? (
                    <div className="text-center py-10 text-stone-400 italic" style={{ fontFamily: 'Georgia, serif' }}>
                      {allTierGuests.length === 0 ? 'No guests in this wave yet' : 'No guests match the current filters'}
                    </div>
                  ) : (
                    <div className="divide-y" style={{ borderColor: '#f3ebd9' }}>
                      {filtered.map((g) => (
                        <GuestRow key={g.id} guest={g} tiers={data.tiers} settings={data.settings}
                          selected={selectedIds.has(g.id)}
                          onToggleSelect={() => toggleSelect(g.id)}
                          onEdit={() => setEditingGuest(g)} onDelete={() => deleteGuest(g.id)}
                          onCycleRsvp={() => cycleRsvp(g.id)} onMove={(tid) => moveGuest(g.id, tid)} />
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}

function WaveProgressList({ waves }) {
  const total = waves.reduce((s, w) => s + w.total, 0);
  if (total === 0) return <EmptyChart message="Add guests to see wave progress" />;
  return (
    <div className="space-y-3 mt-1">
      {waves.map((w) => <WaveProgressRow key={w.id} wave={w} />)}
      <div className="flex items-center gap-4 text-xs text-stone-500 mt-3 pt-2 border-t" style={{ borderColor: '#f3ebd9' }}>
        <LegendDot color={RSVP_YES} label="Yes" />
        <LegendDot color={RSVP_PENDING} label="Pending" />
        <LegendDot color={RSVP_NO} label="No" />
      </div>
    </div>
  );
}

function WaveProgressRow({ wave }) {
  const { name, Yes, No, Pending, total, invited } = wave;
  if (total === 0) {
    return (
      <div className="flex items-center gap-3 py-1">
        <div className="text-sm flex-1 truncate text-stone-500" style={{ fontFamily: 'Georgia, serif' }}>{name}</div>
        <div className="flex-1 h-3 rounded-full" style={{ background: '#f3ebd9' }} />
        <div className="text-xs text-stone-400 italic w-28 text-right">No guests yet</div>
      </div>
    );
  }
  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2">
        <span className="text-sm flex-1 truncate text-stone-700" style={{ fontFamily: 'Georgia, serif' }}>{name}</span>
        {invited && <span className="text-[10px] px-1.5 py-0.5 rounded-full text-stone-500" style={{ background: '#f0e8d6' }}>invited</span>}
        <span className="text-xs text-stone-500">{total}</span>
      </div>
      <div className="flex items-center gap-3">
        <div className="flex-1 h-3 rounded-full overflow-hidden flex" style={{ background: '#f3ebd9' }}>
          {Yes > 0 && <div style={{ width: `${(Yes / total) * 100}%`, background: RSVP_YES }} className="transition-all duration-500" title={`${Yes} yes`} />}
          {Pending > 0 && <div style={{ width: `${(Pending / total) * 100}%`, background: RSVP_PENDING }} className="transition-all duration-500" title={`${Pending} pending`} />}
          {No > 0 && <div style={{ width: `${(No / total) * 100}%`, background: RSVP_NO }} className="transition-all duration-500" title={`${No} no`} />}
        </div>
        <div className="text-xs flex items-center gap-2 w-32 justify-end tabular-nums">
          <span style={{ color: RSVP_YES }} className="font-medium">{Yes}</span>
          <span className="text-stone-300">·</span>
          <span style={{ color: '#7a6c52' }} className="font-medium">{Pending}</span>
          <span className="text-stone-300">·</span>
          <span style={{ color: RSVP_NO }} className="font-medium">{No}</span>
        </div>
      </div>
    </div>
  );
}

// ====== Guests by state chart ======
function GuestsByStateChart({ guests }) {
  const theme = useTheme();
  const data = useMemo(() => {
    const counts = {};
    guests.forEach((g) => {
      const state = (g.address?.state || '').trim();
      if (!state) return;
      const key = state.length <= 3 ? state.toUpperCase() : state; // normalize "ca" → "CA"
      const head = headcount(g);
      counts[key] = (counts[key] || 0) + (head || 1); // count headcount if attending, else 1 per invited guest
    });
    return Object.entries(counts)
      .map(([state, count]) => ({ state, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);
  }, [guests]);

  if (data.length === 0) {
    return <EmptyChart message="Add addresses with states to see geographic breakdown" />;
  }

  return (
    <ResponsiveContainer width="100%" height={Math.max(180, data.length * 32)}>
      <BarChart data={data} layout="vertical" margin={{ top: 8, right: 32, left: 0, bottom: 8 }}>
        <CartesianGrid horizontal={false} strokeDasharray="2 4" stroke="#ece2cd" />
        <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#8a8580' }} stroke="#d6c8ad" />
        <YAxis type="category" dataKey="state" tick={{ fontSize: 12, fill: '#5a4f3a' }} width={60} stroke="#d6c8ad" />
        <Tooltip cursor={{ fill: '#f5ede0' }} contentStyle={{ background: '#fff', border: '1px solid #e8dec9', borderRadius: 8, fontSize: 12 }} />
        <Bar dataKey="count" radius={[0, 6, 6, 0]} fill={theme.accent}
          label={{ position: 'right', fill: '#5a4f3a', fontSize: 12 }} />
      </BarChart>
    </ResponsiveContainer>
  );
}

// ====== Still waiting on panel ======
function StillWaitingOn({ guests, rsvpDeadline, coupleNames, weddingDate }) {
  const theme = useTheme();
  const [copiedId, setCopiedId] = useState(null);

  const pendingInvited = useMemo(() => {
    return guests
      .filter((g) => g.rsvp === 'pending' && g.invitationStatus?.inviteSent)
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [guests]);

  if (pendingInvited.length === 0) {
    return (
      <div className="text-center py-8 text-stone-400 italic text-sm" style={{ fontFamily: 'Georgia, serif' }}>
        {guests.filter((g) => g.rsvp === 'pending').length > 0
          ? 'No invited guests are pending yet — send your invitations first'
          : 'Everyone has responded — nice work'}
      </div>
    );
  }

  const daysLeft = rsvpDeadline ? daysUntil(rsvpDeadline) : null;

  const buildMessage = (guest) => {
    const greeting = guest.name.split(/\s+/)[0] || guest.name;
    const deadlineText = daysLeft !== null && daysLeft > 0
      ? ` Our RSVP deadline is ${formatNiceDate(rsvpDeadline)} — just ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} away!`
      : daysLeft !== null && daysLeft <= 0
        ? ` Our RSVP deadline was ${formatNiceDate(rsvpDeadline)}.`
        : '';
    return `Hi ${greeting},\n\nJust a friendly nudge — we're so excited for ${coupleNames}${weddingDate ? ` on ${weddingDate}` : ''} and haven't heard back from you yet.${deadlineText} Could you let us know if you can make it?\n\nThank you! 💕`;
  };

  const copyMessage = async (guest) => {
    const msg = buildMessage(guest);
    try {
      await navigator.clipboard.writeText(msg);
      setCopiedId(guest.id);
      setTimeout(() => setCopiedId(null), 2200);
    } catch {
      // Fallback: show the message in a prompt so user can copy manually
      prompt('Copy this message:', msg);
    }
  };

  return (
    <div className="space-y-2 max-h-[280px] overflow-y-auto pr-1">
      <div className="text-xs text-stone-500 italic flex items-center gap-1.5 mb-2">
        <Info size={13} />
        <span>
          {pendingInvited.length} {pendingInvited.length === 1 ? 'person is' : 'people are'} pending.
          {daysLeft !== null && daysLeft > 0 && ` ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} until deadline.`}
          {daysLeft !== null && daysLeft <= 0 && ' Deadline has passed.'}
        </span>
      </div>
      {pendingInvited.slice(0, 12).map((g) => (
        <div key={g.id} className="flex items-center gap-2 p-2 rounded-lg border bg-white hover:shadow-sm transition" style={{ borderColor: '#f0e8d6' }}>
          <div className="flex-1 min-w-0">
            <div className="text-sm text-stone-800 truncate" style={{ fontFamily: 'Georgia, serif' }}>{g.name}</div>
            <div className="text-[11px] text-stone-500 truncate">
              {g.email || g.phone || 'No contact info'}
            </div>
          </div>
          <button
            onClick={() => copyMessage(g)}
            className="text-xs px-2.5 py-1.5 rounded-full border transition hover:shadow-sm shrink-0 flex items-center gap-1.5"
            style={{
              borderColor: copiedId === g.id ? theme.accent : '#d6c8ad',
              color: copiedId === g.id ? theme.accent : '#7a6c52',
              background: copiedId === g.id ? withAlpha(theme.accent, 0.1) : 'white',
            }}
            title="Copy a ready-to-send reminder message"
          >
            {copiedId === g.id ? (
              <>
                <Check size={13} /> Copied
              </>
            ) : (
              <>
                <Send size={13} /> Copy nudge
              </>
            )}
          </button>
        </div>
      ))}
      {pendingInvited.length > 12 && (
        <div className="text-xs text-stone-400 italic text-center py-1">
          + {pendingInvited.length - 12} more — use the guest list filter to see them all
        </div>
      )}
    </div>
  );
}

// ====== RSVP Activity Chart ======
// Shows cumulative yes/no responses over time, with optional RSVP deadline marker.
function RsvpActivityChart({ guests, rsvpDeadline }) {
  const theme = useTheme();

  const data = useMemo(() => {
    const responses = guests
      .filter((g) => g.rsvp !== 'pending' && g.rsvpUpdatedAt)
      .map((g) => ({ date: g.rsvpUpdatedAt.slice(0, 10), rsvp: g.rsvp }));

    if (responses.length === 0) return [];

    // Sort by date
    responses.sort((a, b) => a.date.localeCompare(b.date));

    // Group by day
    const byDay = {};
    responses.forEach((r) => {
      if (!byDay[r.date]) byDay[r.date] = { yes: 0, no: 0 };
      byDay[r.date][r.rsvp] += 1;
    });

    // Fill in gaps between dates for a continuous line
    const firstDate = responses[0].date;
    const lastDate = responses[responses.length - 1].date;
    const today = new Date().toISOString().slice(0, 10);
    const endDate = lastDate > today ? lastDate : today;

    const result = [];
    let cumYes = 0, cumNo = 0;
    const start = new Date(firstDate);
    const end = new Date(endDate);
    const msPerDay = 1000 * 60 * 60 * 24;
    for (let t = start.getTime(); t <= end.getTime(); t += msPerDay) {
      const iso = new Date(t).toISOString().slice(0, 10);
      if (byDay[iso]) {
        cumYes += byDay[iso].yes;
        cumNo += byDay[iso].no;
      }
      result.push({
        date: iso,
        label: new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        Attending: cumYes,
        Declined: cumNo,
      });
    }
    return result;
  }, [guests]);

  if (data.length === 0) {
    return (
      <EmptyChart message="Response activity will appear here as guests RSVP" />
    );
  }

  // Find the deadline's position in the chart (if within range)
  const deadlineInRange = rsvpDeadline && data.some((d) => d.date === rsvpDeadline);
  const deadlineLabel = rsvpDeadline && data.find((d) => d.date === rsvpDeadline)?.label;

  return (
    <ResponsiveContainer width="100%" height={240}>
      <AreaChart data={data} margin={{ top: 8, right: 20, left: 0, bottom: 8 }}>
        <defs>
          <linearGradient id="yesGradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor={RSVP_YES} stopOpacity={0.5} />
            <stop offset="95%" stopColor={RSVP_YES} stopOpacity={0.05} />
          </linearGradient>
          <linearGradient id="noGradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor={RSVP_NO} stopOpacity={0.35} />
            <stop offset="95%" stopColor={RSVP_NO} stopOpacity={0.04} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="2 4" stroke="#ece2cd" />
        <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#8a8580' }} stroke="#d6c8ad" />
        <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#8a8580' }} stroke="#d6c8ad" />
        <Tooltip
          contentStyle={{ background: '#fff', border: '1px solid #e8dec9', borderRadius: 8, fontSize: 12 }}
          labelFormatter={(label) => label}
        />
        <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
        {deadlineInRange && (
          <ReferenceLine
            x={deadlineLabel}
            stroke="#b85450"
            strokeDasharray="4 4"
            label={{ value: 'RSVP deadline', position: 'top', fontSize: 10, fill: '#b85450' }}
          />
        )}
        <Area
          type="monotone" dataKey="Attending" stroke={RSVP_YES} strokeWidth={2}
          fillOpacity={1} fill="url(#yesGradient)"
        />
        <Area
          type="monotone" dataKey="Declined" stroke={RSVP_NO} strokeWidth={2}
          fillOpacity={1} fill="url(#noGradient)"
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}

function BulkActionBar({ count, tiers, allTags, onSetRsvp, onMoveToWave, onAddTag, onMarkInvited, onDelete, onClear }) {
  const theme = useTheme();
  return (
    <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 bg-white rounded-2xl border shadow-2xl px-4 py-3 flex items-center gap-3 flex-wrap max-w-[calc(100%-2rem)]"
      style={{ borderColor: '#d6c8ad' }}>
      <div className="flex items-center gap-2 pr-3 border-r" style={{ borderColor: '#f3ebd9' }}>
        <CheckSquare size={20} style={{ color: theme.accent }} />
        <span className="text-sm font-medium text-stone-700">{count} selected</span>
      </div>
      <select value="" onChange={(e) => { onSetRsvp(e.target.value); e.target.value = ''; }}
        className="text-sm px-3 py-1.5 rounded-full border outline-none focus:border-stone-400 cursor-pointer bg-white"
        style={{ borderColor: '#e1d4b3' }}>
        <option value="">Set RSVP…</option>
        <option value="yes">Mark as Yes</option>
        <option value="no">Mark as No</option>
        <option value="pending">Reset to Pending</option>
      </select>
      <select value="" onChange={(e) => { onMoveToWave(e.target.value); e.target.value = ''; }}
        className="text-sm px-3 py-1.5 rounded-full border outline-none focus:border-stone-400 cursor-pointer bg-white"
        style={{ borderColor: '#e1d4b3' }}>
        <option value="">Move to wave…</option>
        {tiers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
      </select>
      <select value="" onChange={(e) => { onAddTag(e.target.value); e.target.value = ''; }}
        className="text-sm px-3 py-1.5 rounded-full border outline-none focus:border-stone-400 cursor-pointer bg-white"
        style={{ borderColor: '#e1d4b3' }}>
        <option value="">Add tag…</option>
        {allTags.map((t) => <option key={t} value={t}>#{t}</option>)}
      </select>
      <button onClick={onMarkInvited}
        className="flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-full border transition hover:bg-stone-50"
        style={{ borderColor: '#d6c8ad', color: theme.accent }}>
        <MailCheck size={20} /> Mark invited
      </button>
      <button onClick={onDelete}
        className="flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-full border transition hover:bg-red-50"
        style={{ borderColor: '#e8c8c5', color: '#b85450' }}>
        <Trash2 size={20} /> Delete
      </button>
      <button onClick={onClear} className="text-stone-400 hover:text-stone-700 transition p-1.5">
        <X size={20} />
      </button>
    </div>
  );
}

// ====== Seating view with drag & drop ======
function SeatingView({ tables, attendees, attendeeMap, seatedAt, unseatedAttendees, totalCapacity, seatedCount, addTable, updateTable, deleteTable, assignToTable, moveSeat, unseat, autoSeatByTags, autoSeatResult, undoAutoSeat, dismissAutoSeatBanner }) {
  const theme = useTheme();
  const { setDraggingId } = useDrag();
  const [unseatedDropOver, setUnseatedDropOver] = useState(false);

  const handleUnseatedDrop = (e) => {
    e.preventDefault();
    setUnseatedDropOver(false);
    setDraggingId(null);
    try {
      const payload = JSON.parse(e.dataTransfer.getData('application/json') || '{}');
      if (payload.attendeeId) unseat(payload.attendeeId);
    } catch {}
  };

  return (
    <div className="max-w-6xl mx-auto px-6 mt-6">
      <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
        <div>
          <h2 className="text-xl text-stone-800" style={{ fontFamily: 'Georgia, serif' }}>Seating Chart</h2>
          <p className="text-sm text-stone-500 mt-0.5">
            {tables.length} {tables.length === 1 ? 'table' : 'tables'} · {seatedCount}/{attendees.length} attendees seated · {totalCapacity} total seats
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {tables.length > 0 && unseatedAttendees.length > 0 && (
            <button
              onClick={autoSeatByTags}
              className="flex items-center gap-2 text-sm px-4 py-2 rounded-full transition hover:shadow-sm border-2"
              style={{ borderColor: theme.accent, color: theme.accent, background: 'white' }}
              title="Group unseated guests onto tables by shared tags (already-seated guests aren't moved)"
            >
              <Sparkles size={18} /> Auto-seat by tags
              <span className="text-xs px-1.5 py-0.5 rounded-full" style={{ background: theme.accentSoftBg }}>
                {unseatedAttendees.length}
              </span>
            </button>
          )}
          <button onClick={addTable}
            className="flex items-center gap-2 text-sm px-4 py-2 rounded-full transition hover:opacity-90"
            style={{ background: theme.accent, color: theme.accentText }}>
            <Plus size={20} /> Add table
          </button>
        </div>
      </div>

      {autoSeatResult && (
        <div
          className="rounded-xl border p-3 mb-4 flex items-center gap-3 text-sm"
          style={{ borderColor: theme.accent, background: theme.accentSoftBg, color: '#3f5340' }}
        >
          <Sparkles size={18} style={{ color: theme.accent }} className="shrink-0" />
          <div className="flex-1">
            <div className="font-medium">
              Auto-seated {autoSeatResult.seated} {autoSeatResult.seated === 1 ? 'person' : 'people'} by tags.
              {autoSeatResult.skipped > 0 && (
                <span className="text-stone-600 font-normal"> {autoSeatResult.skipped} couldn't fit — add more seats or adjust capacity.</span>
              )}
            </div>
            <div className="text-xs text-stone-500 mt-0.5">
              Drag anyone to a different chair or table to fine-tune. Swap with occupied chairs by dropping on them.
            </div>
          </div>
          <button
            onClick={undoAutoSeat}
            className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full transition hover:shadow-sm"
            style={{ borderColor: theme.accent, border: `1px solid ${theme.accent}`, color: theme.accent, background: 'white' }}
          >
            <Undo2 size={13} /> Undo
          </button>
          <button
            onClick={dismissAutoSeatBanner}
            className="text-stone-400 hover:text-stone-600 transition"
            title="Dismiss"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {tables.length > 0 && (
        <div className="bg-white rounded-xl border p-3 mb-4 flex items-start gap-2 text-xs text-stone-600" style={{ borderColor: '#ece2cd' }}>
          <Info size={18} className="text-stone-400 shrink-0 mt-0.5" />
          <span>
            <b className="text-stone-700">Drag and drop</b> to move people between tables, onto specific chairs to set their seating order, or back to "Unseated". Drop on an occupied chair to <b className="text-stone-700">swap</b> two people.
          </span>
        </div>
      )}

      {attendees.length === 0 && (
        <div className="bg-white rounded-2xl border p-10 text-center" style={{ borderColor: '#ece2cd' }}>
          <Sparkles size={28} className="text-stone-300 mx-auto mb-3" />
          <div className="text-stone-500 italic" style={{ fontFamily: 'Georgia, serif' }}>
            Mark some guests as "Yes" first — then come back to seat them.
          </div>
        </div>
      )}

      {attendees.length > 0 && tables.length === 0 && (
        <div className="bg-white rounded-2xl border p-10 text-center" style={{ borderColor: '#ece2cd' }}>
          <Armchair size={28} className="text-stone-300 mx-auto mb-3" />
          <div className="text-stone-500 italic mb-4" style={{ fontFamily: 'Georgia, serif' }}>Add your first table to start seating</div>
          <button onClick={addTable} className="text-sm px-4 py-2 rounded-full transition hover:opacity-90"
            style={{ background: theme.accent, color: theme.accentText }}>Add table</button>
        </div>
      )}

      {tables.length > 0 && (
        <div
          className="bg-white rounded-2xl border p-5 mb-4 transition"
          style={{
            borderColor: unseatedDropOver ? '#b85450' : '#ece2cd',
            background: unseatedDropOver ? '#fdf3f2' : 'white',
          }}
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes('application/json')) {
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
              setUnseatedDropOver(true);
            }
          }}
          onDragLeave={(e) => {
            if (e.currentTarget.contains(e.relatedTarget)) return;
            setUnseatedDropOver(false);
          }}
          onDrop={handleUnseatedDrop}
        >
          <div className="flex items-center gap-2 mb-3">
            <div className="text-sm font-medium text-stone-700" style={{ fontFamily: 'Georgia, serif' }}>Unseated</div>
            <span className="text-xs px-2 py-0.5 rounded-full" style={{ background: '#f3dcd9', color: '#8c3a37' }}>
              {unseatedAttendees.length}
            </span>
            {unseatedDropOver && (
              <span className="text-xs italic text-red-600 ml-2">Drop here to remove from table</span>
            )}
          </div>
          {unseatedAttendees.length === 0 ? (
            <div className="text-center py-3 text-stone-400 italic text-xs" style={{ fontFamily: 'Georgia, serif' }}>
              Everyone is seated — nice work
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {unseatedAttendees.map((a) => (
                <AttendeeChip key={a.id} attendee={a} tables={tables} currentTableId={null}
                  onAssign={(tid) => assignToTable(a.id, tid)} draggable />
              ))}
            </div>
          )}
        </div>
      )}

      {tables.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {tables.map((table) => (
            <TableCard key={table.id} table={table} attendeeMap={attendeeMap} tables={tables}
              onUpdate={(updates) => updateTable(table.id, updates)}
              onDelete={() => deleteTable(table.id)}
              onAssignFirstEmpty={(attendeeId) => assignToTable(attendeeId, table.id)}
              onAssignToAnyTable={assignToTable}
              onMoveSeat={moveSeat} />
          ))}
        </div>
      )}
    </div>
  );
}

function TableCard({ table, attendeeMap, tables, onUpdate, onDelete, onAssignFirstEmpty, onAssignToAnyTable, onMoveSeat }) {
  const theme = useTheme();
  const { setDraggingId } = useDrag();
  const [tableDropOver, setTableDropOver] = useState(false);
  const validSeats = table.seats.filter((id) => id && attendeeMap.has(id));
  const occupiedCount = validSeats.length;
  const isFull = occupiedCount >= table.capacity;

  const mealCounts = {};
  const tagCounts = {};
  validSeats.forEach((id) => {
    const a = attendeeMap.get(id);
    if (!a) return;
    if (a.meal) mealCounts[a.meal] = (mealCounts[a.meal] || 0) + 1;
    (a.tags || []).forEach((t) => { tagCounts[t] = (tagCounts[t] || 0) + 1; });
  });
  const sortedTags = Object.entries(tagCounts).sort(([, a], [, b]) => b - a).map(([t]) => t);
  const sortedMeals = Object.entries(mealCounts).sort(([, a], [, b]) => b - a);

  // Drop on the table card (but not on a specific chair) → assign to first empty
  const handleCardDrop = (e) => {
    if (e.defaultPrevented) return; // chair handled it
    e.preventDefault();
    setTableDropOver(false);
    setDraggingId(null);
    try {
      const payload = JSON.parse(e.dataTransfer.getData('application/json') || '{}');
      if (payload.attendeeId && !isFull) onAssignFirstEmpty(payload.attendeeId);
    } catch {}
  };

  return (
    <div
      className="bg-white rounded-2xl border overflow-hidden transition"
      style={{
        borderColor: tableDropOver ? '#5a6d57' : (isFull ? '#c8d4bf' : '#ece2cd'),
        boxShadow: tableDropOver ? '0 0 0 2px rgba(90, 109, 87, 0.2)' : 'none',
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('application/json')) {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          if (!isFull) setTableDropOver(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget)) return;
        setTableDropOver(false);
      }}
      onDrop={handleCardDrop}
    >
      <div className="px-5 pt-4 pb-3 flex items-start gap-3" style={{ background: '#fbf7ee' }}>
        <div className="flex-1 min-w-0">
          <EditableText value={table.name} onChange={(v) => onUpdate({ name: v })}
            placeholder="Click to rename"
            className="text-stone-800 w-full"
            style={{ fontFamily: 'Georgia, serif', fontSize: '18px' }} pencilSize={18} />
          {sortedTags.length > 0 && (
            <div className="flex items-center gap-1 mt-2 flex-wrap">
              {sortedTags.slice(0, 4).map((t) => (
                <span key={t} className="text-[10px] px-2 py-0.5 rounded-full"
                  style={{ background: tagColor(t) + '40', color: '#5a4f3a', border: `1px solid ${tagColor(t)}80` }}>
                  {t}
                </span>
              ))}
              {sortedTags.length > 4 && <span className="text-[10px] text-stone-400">+{sortedTags.length - 4}</span>}
            </div>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center rounded-lg border overflow-hidden" style={{ borderColor: '#e1d4b3' }}>
            <button
              type="button"
              onClick={() => onUpdate({ shape: 'round' })}
              className="px-2 py-1.5 transition"
              style={{
                background: (table.shape || 'round') === 'round' ? theme.accentSoftBg : 'white',
                color: (table.shape || 'round') === 'round' ? theme.accent : '#8a8580',
              }}
              title="Round table"
              aria-pressed={(table.shape || 'round') === 'round'}
            >
              <Circle size={16} />
            </button>
            <button
              type="button"
              onClick={() => onUpdate({ shape: 'rectangular' })}
              className="px-2 py-1.5 transition border-l"
              style={{
                borderColor: '#e1d4b3',
                background: table.shape === 'rectangular' ? theme.accentSoftBg : 'white',
                color: table.shape === 'rectangular' ? theme.accent : '#8a8580',
              }}
              title="Rectangular table"
              aria-pressed={table.shape === 'rectangular'}
            >
              <RectangleHorizontal size={16} />
            </button>
          </div>
          <div className="text-xs text-stone-500">Seats</div>
          <input type="number" min="1" max="20" value={table.capacity}
            onChange={(e) => onUpdate({ capacity: Math.max(1, Math.min(20, parseInt(e.target.value) || 1)) })}
            className="w-12 px-2 py-1 text-sm rounded border outline-none focus:border-stone-400 bg-white text-center"
            style={{ borderColor: '#e1d4b3' }} />
          <button onClick={onDelete} className="text-stone-400 hover:text-red-600 transition p-1 ml-1">
            <Trash2 size={20} />
          </button>
        </div>
      </div>

      <div className="px-5 py-5 flex justify-center" style={{ background: 'linear-gradient(180deg, #fbf7ee 0%, #faf6ee 100%)' }}>
        <TableShape table={table} attendeeMap={attendeeMap} onMoveSeat={onMoveSeat} />
      </div>

      <div className="px-5 py-3 flex items-center gap-4 flex-wrap text-xs border-t border-b" style={{ borderColor: '#f3ebd9', background: '#fffdf8' }}>
        <span className="px-2 py-0.5 rounded-full" style={{ background: isFull ? '#dde6d6' : '#f0e8d6', color: isFull ? '#3f5340' : '#7a6c52' }}>
          {occupiedCount}/{table.capacity} seated
        </span>
        {sortedMeals.length > 0 && (
          <div className="flex items-center gap-2 flex-wrap">
            <Utensils size={16} className="text-stone-400" />
            {sortedMeals.map(([meal, count]) => (
              <span key={meal} className="flex items-center gap-1" style={{ color: '#5a4f3a' }}>
                <span className="w-2 h-2 rounded-full" style={{ background: mealColorOf(meal, theme.mealOptions) }} />
                {count} {meal.toLowerCase()}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="px-5 py-3">
        {validSeats.length === 0 ? (
          <div className="text-center py-3 text-stone-400 italic text-xs" style={{ fontFamily: 'Georgia, serif' }}>
            Empty table — drag attendees here
          </div>
        ) : (
          <div className="space-y-1.5">
            {validSeats.map((sid) => {
              const a = attendeeMap.get(sid);
              if (!a) return null;
              return <AttendeeChip key={sid} attendee={a} tables={tables} currentTableId={table.id}
                onAssign={(tid) => onAssignToAnyTable(a.id, tid)} draggable />;
            })}
          </div>
        )}
      </div>
    </div>
  );
}

// SVG table base + absolutely-positioned HTML chairs (so chairs are real drop targets)
function TableShape({ table, attendeeMap, onMoveSeat }) {
  const { capacity, seats, id: tableId, shape = 'round' } = table;
  const chairSize = Math.max(9, 14 - capacity * 0.3);

  if (shape === 'rectangular') {
    // Rectangular table: seats along perimeter.
    // For a 2:1 aspect rectangle, long sides get most seats, short ends get 0–2 each.
    const endsEach = Math.min(2, Math.max(0, Math.round(capacity / 8)));
    const longEach = Math.floor((capacity - 2 * endsEach) / 2);
    const extraOnBottom = (capacity - 2 * endsEach) % 2; // if odd, give extra to bottom
    const topCount = longEach;
    const bottomCount = longEach + extraOnBottom;

    // Rectangle geometry (percentages of SVG viewBox 100×100)
    const rectX = 22, rectY = 38, rectW = 56, rectH = 24;
    const rectX2 = rectX + rectW, rectY2 = rectY + rectH;
    const chairOffset = 8; // how far outside the rectangle the chair sits

    const positions = []; // { x, y } for each seat index, in order

    // Top long side: evenly spaced along the top edge
    for (let i = 0; i < topCount; i++) {
      const t = (i + 1) / (topCount + 1);
      positions.push({ x: rectX + t * rectW, y: rectY - chairOffset });
    }
    // Right end
    for (let i = 0; i < endsEach; i++) {
      const t = (i + 1) / (endsEach + 1);
      positions.push({ x: rectX2 + chairOffset, y: rectY + t * rectH });
    }
    // Bottom long side (right to left so seats feel like they "face" each other)
    for (let i = 0; i < bottomCount; i++) {
      const t = 1 - (i + 1) / (bottomCount + 1);
      positions.push({ x: rectX + t * rectW, y: rectY2 + chairOffset });
    }
    // Left end (bottom to top)
    for (let i = 0; i < endsEach; i++) {
      const t = 1 - (i + 1) / (endsEach + 1);
      positions.push({ x: rectX - chairOffset, y: rectY + t * rectH });
    }

    return (
      <div className="relative w-full" style={{ aspectRatio: '1', maxWidth: '280px' }}>
        <svg viewBox="0 0 100 100" className="absolute inset-0 w-full h-full pointer-events-none">
          {/* Shadow */}
          <rect x={rectX + 0.5} y={rectY + 1} width={rectW} height={rectH}
            rx="1.5" fill="#e8dec9" opacity="0.5" />
          {/* Table surface */}
          <rect x={rectX} y={rectY} width={rectW} height={rectH}
            rx="1.5" fill="#fffdf8" stroke="#d6c8ad" strokeWidth="0.5" />
          {/* Inner decorative dashed line (runs down the middle length) */}
          <line x1={rectX + 3} y1={rectY + rectH / 2} x2={rectX2 - 3} y2={rectY + rectH / 2}
            stroke="#ece2cd" strokeWidth="0.3" strokeDasharray="0.7 1" />
        </svg>
        {positions.map((pos, i) => {
          const seatId = seats[i];
          const attendee = seatId ? attendeeMap.get(seatId) : null;
          return (
            <Chair key={i} position={i} tableId={tableId} attendee={attendee}
              size={chairSize} x={pos.x} y={pos.y} onMoveSeat={onMoveSeat} />
          );
        })}
      </div>
    );
  }

  // Round table (default)
  const chairDistance = Math.min(43, 28 + Math.min(capacity, 12) * 1.2);
  const tableRadius = Math.max(15, chairDistance * 0.55);

  return (
    <div className="relative w-full" style={{ aspectRatio: '1', maxWidth: '280px' }}>
      <svg viewBox="0 0 100 100" className="absolute inset-0 w-full h-full pointer-events-none">
        <ellipse cx="50" cy="51.5" rx={tableRadius + 0.5} ry={tableRadius * 0.4} fill="#e8dec9" opacity="0.5" />
        <circle cx="50" cy="50" r={tableRadius} fill="#fffdf8" stroke="#d6c8ad" strokeWidth="0.5" />
        <circle cx="50" cy="50" r={Math.max(tableRadius - 2, 2)} fill="none" stroke="#ece2cd" strokeWidth="0.3" strokeDasharray="0.7 1" />
      </svg>
      {Array.from({ length: capacity }).map((_, i) => {
        const angle = (i / capacity) * 2 * Math.PI - Math.PI / 2;
        const x = 50 + Math.cos(angle) * chairDistance;
        const y = 50 + Math.sin(angle) * chairDistance;
        const seatId = seats[i];
        const attendee = seatId ? attendeeMap.get(seatId) : null;
        return (
          <Chair key={i} position={i} tableId={tableId} attendee={attendee}
            size={chairSize} x={x} y={y} onMoveSeat={onMoveSeat} />
        );
      })}
    </div>
  );
}

function Chair({ position, tableId, attendee, size, x, y, onMoveSeat }) {
  const theme = useTheme();
  const [isDragOver, setIsDragOver] = useState(false);
  const { draggingId, setDraggingId } = useDrag();
  const isSource = attendee && draggingId === attendee.id;

  const handleDragStart = (e) => {
    if (!attendee) return;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('application/json', JSON.stringify({
      attendeeId: attendee.id, fromTableId: tableId, fromPosition: position,
    }));
    setDraggingId(attendee.id);
  };
  const handleDragEnd = () => setDraggingId(null);

  const handleDragOver = (e) => {
    if (e.dataTransfer.types.includes('application/json')) {
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = 'move';
      setIsDragOver(true);
    }
  };
  const handleDragLeave = () => setIsDragOver(false);

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
    setDraggingId(null);
    try {
      const payload = JSON.parse(e.dataTransfer.getData('application/json') || '{}');
      if (payload.attendeeId) {
        onMoveSeat(payload.attendeeId, tableId, position);
      }
    } catch {}
  };

  const fillColor = attendee ? mealColorOf(attendee.meal, theme.mealOptions) : 'transparent';

  return (
    <div
      style={{
        position: 'absolute',
        left: `${x}%`,
        top: `${y}%`,
        width: `${size}%`,
        height: `${size}%`,
        transform: `translate(-50%, -50%) ${isDragOver ? 'scale(1.3)' : 'scale(1)'}`,
        transformOrigin: 'center',
        transition: 'transform 0.15s, opacity 0.15s',
        opacity: isSource ? 0.3 : 1,
        cursor: attendee ? 'grab' : 'default',
        zIndex: isDragOver ? 20 : (attendee ? 2 : 1),
      }}
      draggable={!!attendee}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      title={attendee ? `${attendee.name}${attendee.meal ? ` — ${attendee.meal}` : ''}` : 'Empty seat'}
      className="rounded-full select-none"
    >
      <div
        className="w-full h-full rounded-full flex items-center justify-center relative overflow-hidden"
        style={{
          background: fillColor,
          border: attendee
            ? `2px solid ${isDragOver ? '#5a6d57' : 'rgba(255,255,255,0.6)'}`
            : `1.5px dashed ${isDragOver ? '#5a6d57' : '#d6c8ad'}`,
          boxShadow: isDragOver ? '0 4px 10px rgba(90, 109, 87, 0.25)' : 'none',
        }}
      >
        {attendee?.photo ? (
          <img src={attendee.photo} alt="" className="absolute inset-0 w-full h-full object-cover pointer-events-none" draggable={false} />
        ) : attendee ? (
          <span className="text-white font-semibold pointer-events-none" style={{ fontSize: '0.55rem' }}>
            {initials(attendee.name)}
          </span>
        ) : null}
        {attendee?.type === 'kid' && (
          <span className="absolute -top-1 -right-1 text-[8px] pointer-events-none">👶</span>
        )}
        {attendee?.type === 'plus' && (
          <span className="absolute -top-1 -right-1 text-[7px] font-bold text-white rounded-full flex items-center justify-center pointer-events-none"
            style={{ background: '#7a6c52', width: '0.75rem', height: '0.75rem' }}>+</span>
        )}
      </div>
    </div>
  );
}

function AttendeeChip({ attendee, tables, currentTableId, onAssign, draggable }) {
  const theme = useTheme();
  const { draggingId, setDraggingId } = useDrag();
  const isSource = draggingId === attendee.id;
  const mealColor = mealColorOf(attendee.meal, theme.mealOptions);
  const typeBadge = attendee.type === 'plus' ? '+1' : attendee.type === 'kid' ? '👶' : null;

  const handleDragStart = (e) => {
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('application/json', JSON.stringify({
      attendeeId: attendee.id, fromTableId: currentTableId, fromPosition: null,
    }));
    setDraggingId(attendee.id);
  };
  const handleDragEnd = () => setDraggingId(null);

  return (
    <div
      className="flex items-start gap-2 p-2 rounded-lg border bg-white transition"
      style={{
        borderColor: '#f0e8d6',
        opacity: isSource ? 0.4 : 1,
        cursor: draggable ? 'grab' : 'default',
      }}
      draggable={draggable}
      onDragStart={draggable ? handleDragStart : undefined}
      onDragEnd={draggable ? handleDragEnd : undefined}
    >
      {draggable && (
        <GripVertical size={14} className="text-stone-300 shrink-0" />
      )}
      {attendee.photo ? (
        <img src={attendee.photo} alt="" className="w-7 h-7 rounded-full object-cover shrink-0" draggable={false} />
      ) : (
        <div className="w-7 h-7 rounded-full flex items-center justify-center text-[10px] text-white font-semibold shrink-0"
          style={{ background: mealColor }} title={attendee.meal || 'No meal selected'}>
          {initials(attendee.name)}
        </div>
      )}
      <div className="flex-1 min-w-0">
        <div className="text-xs text-stone-800 leading-tight break-words flex items-center flex-wrap gap-1" style={{ fontFamily: 'Georgia, serif' }} title={attendee.name}>
          <span>{attendee.name}</span>
          {typeBadge && <span className="text-[10px] text-stone-500">{typeBadge}</span>}
          {attendee.dietary && (
            <AlertCircle size={11} className="text-amber-600 shrink-0" aria-label="dietary restriction" title={`Dietary: ${attendee.dietary}`} />
          )}
          {attendee.accessibility && (
            <Accessibility size={11} className="text-stone-600 shrink-0" aria-label="accessibility need" title={`Accessibility: ${attendee.accessibility}`} />
          )}
        </div>
        {attendee.meal && (
          <div className="text-[10px] text-stone-500 mt-0.5 truncate">{attendee.meal}</div>
        )}
        {attendee.tags && attendee.tags.length > 0 && (
          <div className="flex flex-wrap items-center gap-1 mt-1">
            {attendee.tags.map((t) => (
              <span key={t} className="text-[9px] px-1.5 py-0.5 rounded-full leading-tight"
                style={{ background: tagColor(t) + '40', color: '#5a4f3a', whiteSpace: 'nowrap' }}>
                {t}
              </span>
            ))}
          </div>
        )}
      </div>
      <select value={currentTableId || ''}
        onChange={(e) => onAssign(e.target.value || null)}
        className="text-[11px] bg-transparent border rounded px-1.5 py-1 text-stone-600 outline-none focus:border-stone-400 max-w-[110px]"
        style={{ borderColor: '#e1d4b3' }}
        title="Or use this dropdown (e.g., on mobile)">
        <option value="">— Unseated</option>
        {tables.map((t) => {
          const validCount = t.seats.filter(Boolean).length;
          const isFull = t.id !== currentTableId && validCount >= t.capacity;
          return (
            <option key={t.id} value={t.id} disabled={isFull}>
              {t.name} {isFull ? '(full)' : ''}
            </option>
          );
        })}
      </select>
    </div>
  );
}

// ====== Swipe-to-invite view ======
function SwipeView({ tiers, savedTags, onInvite, onSaveTag }) {
  const theme = useTheme();
  const [photos, setPhotos] = useState([]); // queue of candidates
  const [currentIndex, setCurrentIndex] = useState(0);
  const [editName, setEditName] = useState('');
  const [editTags, setEditTags] = useState([]);
  const [defaultTier, setDefaultTier] = useState(tiers[0]?.id || '');
  const [counts, setCounts] = useState({ invited: 0, skipped: 0 });
  const [history, setHistory] = useState([]); // for undo
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [exitDirection, setExitDirection] = useState(null);
  const [uploading, setUploading] = useState(false);
  const startPos = useRef({ x: 0, y: 0 });

  // Reset edit fields whenever we move to a new card
  useEffect(() => {
    setEditName('');
    setEditTags([]);
    setDragOffset({ x: 0, y: 0 });
    setExitDirection(null);
    setIsDragging(false);
  }, [currentIndex]);

  const handleFiles = async (fileList) => {
    if (!fileList || fileList.length === 0) return;
    setUploading(true);
    try {
      const files = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
      const results = await Promise.all(files.map(async (file) => {
        try {
          const dataUrl = await resizeImage(file);
          // Best-effort name suggestion from filename (drop extension, humanize underscores)
          const suggestedName = file.name
            .replace(/\.[^/.]+$/, '')
            .replace(/[-_]+/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
          return { id: newId('photo'), dataUrl, suggestedName };
        } catch { return null; }
      }));
      const valid = results.filter(Boolean);
      if (valid.length > 0) {
        setPhotos((prev) => [...prev, ...valid]);
      }
    } finally {
      setUploading(false);
    }
  };

  const swipe = (direction) => {
    if (currentIndex >= photos.length || exitDirection) return;
    const photo = photos[currentIndex];
    const name = (editName || photo.suggestedName || 'Unnamed').trim();

    let addedGuestId = null;
    if (direction === 'right') {
      addedGuestId = onInvite({
        tierId: defaultTier,
        name,
        photo: photo.dataUrl,
        tags: editTags,
      });
      setCounts((p) => ({ ...p, invited: p.invited + 1 }));
    } else {
      setCounts((p) => ({ ...p, skipped: p.skipped + 1 }));
    }

    // Record action for undo
    setHistory((h) => [...h, { index: currentIndex, direction, addedGuestId, photo, name, tags: editTags }]);

    setExitDirection(direction);
    setTimeout(() => setCurrentIndex((p) => p + 1), 320);
  };

  const undoLast = () => {
    if (history.length === 0) return;
    const last = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    if (last.direction === 'right') {
      setCounts((p) => ({ ...p, invited: Math.max(0, p.invited - 1) }));
      // Note: we don't auto-remove the guest — they may have been edited. User can delete manually.
    } else {
      setCounts((p) => ({ ...p, skipped: Math.max(0, p.skipped - 1) }));
    }
    setCurrentIndex(last.index);
    setEditName(last.name);
    setEditTags(last.tags || []);
  };

  // Pointer events unify mouse + touch
  const handlePointerDown = (e) => {
    // Don't start drag if the pointer is on an input/button
    if (e.target.closest('input, select, textarea, button, label, [data-no-drag]')) return;
    startPos.current = { x: e.clientX, y: e.clientY };
    setIsDragging(true);
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
  };
  const handlePointerMove = (e) => {
    if (!isDragging) return;
    setDragOffset({ x: e.clientX - startPos.current.x, y: e.clientY - startPos.current.y });
  };
  const handlePointerUp = () => {
    if (!isDragging) return;
    setIsDragging(false);
    if (Math.abs(dragOffset.x) > 100) {
      swipe(dragOffset.x > 0 ? 'right' : 'left');
    } else {
      setDragOffset({ x: 0, y: 0 });
    }
  };

  const photo = photos[currentIndex];
  const nextPhoto = photos[currentIndex + 1];
  const allDone = photos.length > 0 && currentIndex >= photos.length;

  // No photos yet — show upload zone
  if (photos.length === 0) {
    return (
      <div className="max-w-2xl mx-auto px-6 mt-6">
        <div className="mb-6">
          <h2 className="text-xl text-stone-800" style={{ fontFamily: 'Georgia, serif' }}>Swipe to invite</h2>
          <p className="text-sm text-stone-500 mt-0.5">
            Upload photos and decide who makes the cut. Swipe right to invite, left to skip.
          </p>
        </div>
        <UploadZone onFiles={handleFiles} uploading={uploading} />
        <SocialImportNote />
      </div>
    );
  }

  // Finished queue
  if (allDone) {
    return (
      <div className="max-w-2xl mx-auto px-6 mt-6">
        <div className="bg-white rounded-2xl border p-10 text-center" style={{ borderColor: '#ece2cd' }}>
          <Sparkles size={36} className="text-stone-300 mx-auto mb-3" />
          <div className="text-2xl text-stone-800 italic mb-2" style={{ fontFamily: 'Georgia, serif' }}>
            All done!
          </div>
          <div className="text-sm text-stone-600 mb-6">
            <span style={{ color: theme.accent }} className="font-semibold text-base">{counts.invited}</span> invited
            {' · '}
            <span className="text-stone-500 font-semibold text-base">{counts.skipped}</span> skipped
          </div>
          <div className="flex items-center justify-center gap-2 flex-wrap">
            <UploadButton onFiles={handleFiles} uploading={uploading} small>
              Upload more photos
            </UploadButton>
            <button
              onClick={() => {
                setPhotos([]);
                setCurrentIndex(0);
                setCounts({ invited: 0, skipped: 0 });
                setHistory([]);
              }}
              className="text-sm px-4 py-2 rounded-full border transition hover:bg-stone-50"
              style={{ borderColor: '#d6c8ad', color: '#7a6c52' }}
            >
              Start fresh
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Active card state
  let cardTransform;
  if (exitDirection === 'right') {
    cardTransform = 'translate(140%, -40px) rotate(25deg)';
  } else if (exitDirection === 'left') {
    cardTransform = 'translate(-140%, -40px) rotate(-25deg)';
  } else {
    const rotation = dragOffset.x * 0.05;
    cardTransform = `translate(${dragOffset.x}px, ${dragOffset.y}px) rotate(${rotation}deg)`;
  }
  const cardTransition = isDragging ? 'none' : 'transform 0.3s cubic-bezier(0.4, 0, 0.2, 1)';

  return (
    <div className="max-w-2xl mx-auto px-6 mt-6">
      <div className="mb-4 flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-xl text-stone-800" style={{ fontFamily: 'Georgia, serif' }}>Swipe to invite</h2>
          <p className="text-sm text-stone-500 mt-0.5">
            {currentIndex + 1} of {photos.length} · {counts.invited} invited · {counts.skipped} skipped
          </p>
        </div>
        <div className="flex items-center gap-2">
          {history.length > 0 && (
            <button
              onClick={undoLast}
              className="flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-full border transition hover:bg-stone-50"
              style={{ borderColor: '#d6c8ad', color: '#7a6c52' }}
            >
              <Undo2 size={16} /> Undo
            </button>
          )}
          <UploadButton onFiles={handleFiles} uploading={uploading} small>
            Add more
          </UploadButton>
        </div>
      </div>

      {/* Card stack */}
      <div className="relative mx-auto" style={{ maxWidth: '400px', height: '600px' }}>
        {/* Peek of next card */}
        {nextPhoto && !exitDirection && (
          <div
            className="absolute inset-0 bg-white rounded-3xl border shadow"
            style={{
              borderColor: '#ece2cd',
              transform: 'scale(0.95) translateY(14px)',
              opacity: 0.5,
              zIndex: 1,
              pointerEvents: 'none',
            }}
          >
            <img src={nextPhoto.dataUrl} alt="" className="w-full h-3/5 object-cover rounded-t-3xl" />
          </div>
        )}

        {/* Active card */}
        <div
          className="absolute inset-0 bg-white rounded-3xl border shadow-2xl overflow-hidden select-none"
          style={{
            borderColor: '#ece2cd',
            transform: cardTransform,
            transition: cardTransition,
            zIndex: 10,
            cursor: isDragging ? 'grabbing' : 'grab',
            touchAction: 'none',
          }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        >
          {/* INVITE / SKIP stamps */}
          <div
            className="absolute top-8 right-6 z-20 px-5 py-2 rounded-xl border-4 pointer-events-none"
            style={{
              color: theme.accent,
              borderColor: theme.accent,
              opacity: Math.max(0, dragOffset.x / 100),
              transform: 'rotate(15deg)',
              fontFamily: 'Georgia, serif',
              fontWeight: 700,
              fontSize: '1.8rem',
              letterSpacing: '0.05em',
            }}
          >
            INVITE
          </div>
          <div
            className="absolute top-8 left-6 z-20 px-5 py-2 rounded-xl border-4 pointer-events-none"
            style={{
              color: '#b85450',
              borderColor: '#b85450',
              opacity: Math.max(0, -dragOffset.x / 100),
              transform: 'rotate(-15deg)',
              fontFamily: 'Georgia, serif',
              fontWeight: 700,
              fontSize: '1.8rem',
              letterSpacing: '0.05em',
            }}
          >
            SKIP
          </div>

          {/* Photo */}
          <div className="w-full bg-stone-100 pointer-events-none" style={{ height: '60%' }}>
            <img src={photo.dataUrl} alt="" className="w-full h-full object-cover" draggable={false} />
          </div>

          {/* Form — note data-no-drag so dragging from within form doesn't move the card */}
          <div className="p-4 space-y-2.5" data-no-drag>
            <input
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              placeholder={photo.suggestedName || 'Name this guest'}
              className="w-full px-3 py-2 rounded-lg border outline-none focus:border-stone-400 bg-white"
              style={{ borderColor: '#e1d4b3', fontFamily: 'Georgia, serif', fontSize: '17px' }}
            />
            <select
              value={defaultTier}
              onChange={(e) => setDefaultTier(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border outline-none focus:border-stone-400 bg-white text-sm"
              style={{ borderColor: '#e1d4b3' }}
            >
              {tiers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            <TagInput
              value={editTags}
              onChange={setEditTags}
              suggestions={savedTags}
              onSaveTag={onSaveTag}
            />
          </div>
        </div>
      </div>

      {/* Action buttons */}
      <div className="flex items-center justify-center gap-6 mt-6">
        <button
          onClick={() => swipe('left')}
          className="w-16 h-16 rounded-full flex items-center justify-center transition hover:scale-105 shadow-md"
          style={{ background: 'white', border: '2px solid #b85450', color: '#b85450' }}
          title="Skip (left arrow)"
        >
          <X size={32} strokeWidth={2.5} />
        </button>
        <div className="text-xs text-stone-400 italic" style={{ fontFamily: 'Georgia, serif' }}>
          drag or tap
        </div>
        <button
          onClick={() => swipe('right')}
          className="w-16 h-16 rounded-full flex items-center justify-center transition hover:scale-105 shadow-md"
          style={{ background: 'white', border: `2px solid ${theme.accent}`, color: theme.accent }}
          title="Invite (right arrow)"
        >
          <Heart size={30} strokeWidth={2.5} fill={theme.accent} />
        </button>
      </div>
    </div>
  );
}

function UploadZone({ onFiles, uploading }) {
  const [dragOver, setDragOver] = useState(false);
  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        onFiles(e.dataTransfer.files);
      }}
      className="bg-white rounded-2xl border-2 border-dashed p-12 text-center transition"
      style={{ borderColor: dragOver ? '#5a6d57' : '#d6c8ad', background: dragOver ? '#f3f6ef' : 'white' }}
    >
      <Camera size={40} className="text-stone-300 mx-auto mb-3" />
      <div className="text-stone-700 mb-2" style={{ fontFamily: 'Georgia, serif', fontSize: '19px' }}>
        Drop photos here
      </div>
      <div className="text-sm text-stone-500 mb-5">
        or click below to browse your files
      </div>
      <UploadButton onFiles={onFiles} uploading={uploading}>
        {uploading ? 'Processing…' : 'Choose photos'}
      </UploadButton>
      <div className="text-xs text-stone-400 mt-4 italic" style={{ fontFamily: 'Georgia, serif' }}>
        Tip: photos are resized for privacy — originals never leave your device
      </div>
    </div>
  );
}

function UploadButton({ onFiles, uploading, children, small }) {
  const theme = useTheme();
  const inputId = useRef(`upload-${Math.random().toString(36).slice(2, 10)}`).current;
  return (
    <>
      <input
        type="file" accept="image/*" multiple
        id={inputId}
        onChange={(e) => { onFiles(e.target.files); e.target.value = ''; }}
        className="hidden"
      />
      <label
        htmlFor={inputId}
        className={`inline-flex items-center gap-2 rounded-full transition hover:opacity-90 cursor-pointer ${small ? 'text-sm px-4 py-2' : 'px-5 py-2.5'} ${uploading ? 'opacity-60 pointer-events-none' : ''}`}
        style={{ background: theme.accent, color: theme.accentText }}
      >
        <ImageIcon size={small ? 16 : 20} />
        {children}
      </label>
    </>
  );
}

function SocialImportNote() {
  return (
    <div className="mt-4 bg-white rounded-xl border p-4 flex gap-3" style={{ borderColor: '#ece2cd' }}>
      <Info size={20} className="text-stone-400 shrink-0 mt-0.5" />
      <div className="text-xs text-stone-600 leading-relaxed">
        <b className="text-stone-700">About Google Photos, Facebook, and Instagram:</b> importing
        directly from these services requires OAuth authentication and platform API access, which
        isn't available in this artifact preview. To use photos from those apps, save them to your
        device first (long-press → save on mobile, or right-click → save image on desktop), then
        upload the files here. Your photos stay on your device and are resized locally before
        being stored.
      </div>
    </div>
  );
}

function CountdownBanner({ weddingDateISO, rsvpDeadline, pendingCount }) {
  const theme = useTheme();
  const rsvpDays = daysUntil(rsvpDeadline);
  const weddingDays = daysUntil(weddingDateISO);

  // If neither date is set, render nothing
  if (rsvpDays === null && weddingDays === null) return null;

  // Tile factory — each countdown gets its own tile
  const tiles = [];

  if (rsvpDays !== null) {
    let tone, title, detail;
    if (rsvpDays > 14) {
      tone = { bg: withAlpha(theme.accent, 0.08), border: withAlpha(theme.accent, 0.3), iconBg: withAlpha(theme.accent, 0.15), iconColor: theme.accent, titleColor: '#3f5340' };
      title = `${rsvpDays} days until RSVPs close`;
      detail = `Deadline: ${formatNiceDate(rsvpDeadline)}`;
    } else if (rsvpDays > 0) {
      tone = { bg: '#fdf3e8', border: '#f0d9b8', iconBg: '#f5e1bd', iconColor: '#a06d2b', titleColor: '#7a5120' };
      title = rsvpDays === 1 ? 'RSVP deadline tomorrow' : `${rsvpDays} days until RSVPs close`;
      detail = pendingCount > 0
        ? `${pendingCount} ${pendingCount === 1 ? 'guest' : 'guests'} still pending — time to nudge`
        : `Deadline: ${formatNiceDate(rsvpDeadline)}`;
    } else if (rsvpDays === 0) {
      tone = { bg: '#fef3f2', border: '#f5c8c4', iconBg: '#f3d5d2', iconColor: '#b85450', titleColor: '#8c3a37' };
      title = 'RSVPs close today';
      detail = pendingCount > 0 ? `${pendingCount} ${pendingCount === 1 ? 'guest hasn\u2019t' : 'guests haven\u2019t'} responded yet` : 'All guests have responded';
    } else {
      tone = { bg: '#f5f4f1', border: '#e5e2db', iconBg: '#e8e5dd', iconColor: '#6b665c', titleColor: '#4a463e' };
      const past = Math.abs(rsvpDays);
      title = `RSVP deadline passed ${past} ${past === 1 ? 'day' : 'days'} ago`;
      detail = pendingCount > 0
        ? `${pendingCount} ${pendingCount === 1 ? 'guest' : 'guests'} never responded`
        : 'Final count is in';
    }
    tiles.push({ key: 'rsvp', icon: <Clock size={20} />, title, detail, tone });
  }

  if (weddingDays !== null) {
    let tone, title, detail;
    if (weddingDays > 0) {
      tone = { bg: withAlpha(theme.accent, 0.08), border: withAlpha(theme.accent, 0.3), iconBg: withAlpha(theme.accent, 0.15), iconColor: theme.accent, titleColor: '#3f5340' };
      if (weddingDays === 1) {
        title = 'The big day is tomorrow';
      } else if (weddingDays <= 7) {
        title = `${weddingDays} days until the wedding!`;
      } else {
        title = `${weddingDays} days until the wedding`;
      }
      detail = formatNiceDate(weddingDateISO);
    } else if (weddingDays === 0) {
      tone = { bg: withAlpha(theme.accent, 0.18), border: theme.accent, iconBg: theme.accent, iconColor: theme.accentText, titleColor: '#3f5340' };
      title = "It's today! 💕";
      detail = formatNiceDate(weddingDateISO);
    } else {
      tone = { bg: '#fbf7ee', border: '#ece2cd', iconBg: '#f0e8d6', iconColor: '#7a6c52', titleColor: '#5a4f3a' };
      const past = Math.abs(weddingDays);
      title = past === 1 ? 'Wedding was yesterday' : `Wedding was ${past} days ago`;
      detail = `Congratulations on ${formatNiceDate(weddingDateISO)}`;
    }
    tiles.push({ key: 'wedding', icon: <CalendarDays size={20} />, title, detail, tone });
  }

  return (
    <div className="max-w-6xl mx-auto px-6 mt-4">
      <div className={`grid gap-3 ${tiles.length === 2 ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'}`}>
        {tiles.map((t) => (
          <div
            key={t.key}
            className="rounded-xl border p-4 flex items-center gap-3"
            style={{ background: t.tone.bg, borderColor: t.tone.border }}
          >
            <div
              className="w-10 h-10 rounded-full flex items-center justify-center shrink-0"
              style={{ background: t.tone.iconBg, color: t.tone.iconColor }}
            >
              {t.icon}
            </div>
            <div className="flex-1 min-w-0">
              <div
                className="text-sm leading-tight"
                style={{ fontFamily: 'Georgia, serif', fontSize: '16px', color: t.tone.titleColor, fontWeight: 500 }}
              >
                {t.title}
              </div>
              <div className="text-xs text-stone-600 mt-0.5">{t.detail}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function CoupleAvatar({ photo, onChange }) {
  const theme = useTheme();
  const [busy, setBusy] = useState(false);
  const [hover, setHover] = useState(false);
  const fileInputRef = useRef(null);

  const openPicker = () => {
    // Use the ref directly — more reliable than label+htmlFor when the input is display:none
    if (fileInputRef.current && !busy) {
      fileInputRef.current.click();
    }
  };

  const handleFile = async (file) => {
    if (!file) {
      console.warn('CoupleAvatar: no file selected');
      return;
    }
    if (!file.type.startsWith('image/')) {
      console.warn('CoupleAvatar: rejected non-image file:', file.type);
      return;
    }
    setBusy(true);
    try {
      const dataUrl = await resizeImage(file, 200, 0.8);
      if (!dataUrl) throw new Error('resizeImage returned empty');
      onChange(dataUrl);
    } catch (err) {
      console.error('CoupleAvatar: failed to process photo', err);
      alert('Sorry, that photo could not be processed. Try a different image.');
    } finally {
      setBusy(false);
    }
  };

  const removePhoto = (e) => {
    e.preventDefault();
    e.stopPropagation();
    onChange(null);
  };

  return (
    <div
      className="relative shrink-0 group"
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      {/* Hidden file input — positioned absolutely rather than display:none for max browser compatibility */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        style={{ position: 'absolute', width: 1, height: 1, opacity: 0, pointerEvents: 'none' }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          handleFile(file);
          e.target.value = '';
        }}
      />

      {photo ? (
        <>
          <button
            type="button"
            onClick={openPicker}
            className="block w-12 h-12 rounded-full overflow-hidden border-2 transition hover:shadow-md p-0"
            style={{ borderColor: theme.accent, background: 'transparent' }}
            title="Click to replace photo"
          >
            <img src={photo} alt="Couple" className="w-full h-full object-cover" draggable={false} />
          </button>
          {hover && !busy && (
            <button
              type="button"
              onClick={openPicker}
              className="absolute inset-0 rounded-full flex items-center justify-center"
              style={{ background: 'rgba(0, 0, 0, 0.45)', cursor: 'pointer', border: 'none' }}
            >
              <Camera size={18} className="text-white" />
            </button>
          )}
          <button
            type="button"
            onClick={removePhoto}
            className="absolute -top-1 -right-1 w-5 h-5 rounded-full flex items-center justify-center shadow-md transition hover:scale-110 opacity-0 group-hover:opacity-100"
            style={{ background: 'white', border: '1px solid #d6c8ad', color: '#8c3a37' }}
            title="Remove photo (revert to icon)"
          >
            <X size={12} strokeWidth={2.5} />
          </button>
        </>
      ) : (
        <button
          type="button"
          onClick={openPicker}
          className="w-12 h-12 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition hover:shadow-md relative p-0"
          style={{ background: theme.accent, border: 'none' }}
          title="Click to upload a photo of yourselves"
        >
          <Heart size={22} style={{ color: theme.accentText }} fill={theme.accentText} />
          {hover && !busy && (
            <div
              className="absolute inset-0 rounded-full flex items-center justify-center"
              style={{ background: 'rgba(0, 0, 0, 0.35)' }}
            >
              <Camera size={18} className="text-white" />
            </div>
          )}
        </button>
      )}

      {busy && (
        <div
          className="absolute inset-0 rounded-full flex items-center justify-center"
          style={{ background: 'rgba(255, 255, 255, 0.8)' }}
        >
          <div className="w-4 h-4 rounded-full border-2 border-stone-400 border-t-transparent animate-spin" />
        </div>
      )}
    </div>
  );
}

function RingLoader({ size = 80 }) {
  return (
    <div style={{ width: size, height: size }} aria-label="Loading" role="status">
      <style>{`
        @keyframes ring-spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
        @keyframes ring-sparkle {
          0%, 100% {
            opacity: 0.3;
            transform: scale(0.85);
          }
          50% {
            opacity: 1;
            transform: scale(1.15);
          }
        }
        @keyframes ring-sparkle-offset {
          0%, 100% {
            opacity: 1;
            transform: scale(1.1);
          }
          50% {
            opacity: 0.35;
            transform: scale(0.8);
          }
        }
        .ring-loader-root {
          width: 100%;
          height: 100%;
          animation: ring-spin 3.2s linear infinite;
          transform-origin: 50% 50%;
        }
        .ring-loader-diamond {
          transform-origin: 50px 12px;
          animation: ring-sparkle 1.6s ease-in-out infinite;
        }
        .ring-loader-sparkle-1 {
          transform-origin: 72px 22px;
          animation: ring-sparkle-offset 1.6s ease-in-out infinite;
        }
        .ring-loader-sparkle-2 {
          transform-origin: 28px 22px;
          animation: ring-sparkle 1.6s ease-in-out 0.4s infinite;
        }
      `}</style>
      <svg viewBox="0 0 100 100" className="ring-loader-root" xmlns="http://www.w3.org/2000/svg">
        <defs>
          {/* Gold band gradient — subtle metallic sheen */}
          <linearGradient id="ringGold" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#e8c978" />
            <stop offset="30%" stopColor="#d4a84a" />
            <stop offset="55%" stopColor="#f5dc9a" />
            <stop offset="75%" stopColor="#b89968" />
            <stop offset="100%" stopColor="#9a7e4e" />
          </linearGradient>
          {/* Inner shadow for band depth */}
          <linearGradient id="ringInner" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#8a6f3e" stopOpacity="0.4" />
            <stop offset="100%" stopColor="#8a6f3e" stopOpacity="0" />
          </linearGradient>
          {/* Diamond gradient — white with bluish tint */}
          <linearGradient id="ringDiamond" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="40%" stopColor="#e6f0f8" />
            <stop offset="100%" stopColor="#a8c4d8" />
          </linearGradient>
          {/* Diamond top face — brightest */}
          <linearGradient id="ringDiamondTop" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="100%" stopColor="#dbe8f1" />
          </linearGradient>
        </defs>

        {/* Shadow under ring */}
        <ellipse cx="50" cy="90" rx="22" ry="3" fill="#000" opacity="0.1" />

        {/* Band outer (gold) */}
        <circle cx="50" cy="55" r="28" fill="none" stroke="url(#ringGold)" strokeWidth="8" />
        {/* Band inner shadow — creates thickness illusion */}
        <circle cx="50" cy="55" r="28" fill="none" stroke="url(#ringInner)" strokeWidth="8" />
        {/* Highlight on band */}
        <path d="M 30 46 Q 50 38, 70 46" fill="none" stroke="#fff8e0" strokeWidth="1.2" strokeLinecap="round" opacity="0.7" />

        {/* Prongs holding the diamond — four tiny lines */}
        <g stroke="url(#ringGold)" strokeWidth="1.5" strokeLinecap="round">
          <line x1="44" y1="22" x2="46" y2="17" />
          <line x1="56" y1="22" x2="54" y2="17" />
          <line x1="44" y1="8" x2="46" y2="13" />
          <line x1="56" y1="8" x2="54" y2="13" />
        </g>

        {/* Diamond — rotated square with facet lines */}
        <g className="ring-loader-diamond">
          {/* Main diamond body */}
          <polygon
            points="50,2 62,12 50,24 38,12"
            fill="url(#ringDiamond)"
            stroke="#8aa8c0"
            strokeWidth="0.4"
          />
          {/* Top facet — brightest */}
          <polygon
            points="50,2 62,12 50,12 38,12"
            fill="url(#ringDiamondTop)"
            opacity="0.9"
          />
          {/* Facet lines for the cut */}
          <line x1="50" y1="2" x2="50" y2="24" stroke="#8aa8c0" strokeWidth="0.3" opacity="0.6" />
          <line x1="38" y1="12" x2="62" y2="12" stroke="#8aa8c0" strokeWidth="0.3" opacity="0.6" />
          {/* Highlight sparkle dot */}
          <circle cx="45" cy="8" r="1.4" fill="#ffffff" opacity="0.95" />
        </g>

        {/* Tiny sparkles around the diamond */}
        <g className="ring-loader-sparkle-1" fill="#fff8e0">
          <path d="M 72 22 L 73 19 L 74 22 L 77 23 L 74 24 L 73 27 L 72 24 L 69 23 Z" opacity="0.9" />
        </g>
        <g className="ring-loader-sparkle-2" fill="#fff8e0">
          <path d="M 28 22 L 28.5 20 L 29 22 L 31 22.5 L 29 23 L 28.5 25 L 28 23 L 26 22.5 Z" opacity="0.8" />
        </g>
      </svg>
    </div>
  );
}

function StatCard({ label, big, sub, progress, icon, barColor, trackColor }) {
  return (
    <div className="bg-white rounded-2xl p-4 border" style={{ borderColor: '#ece2cd' }}>
      <div className="flex items-center justify-between">
        <div className="text-xs uppercase tracking-widest text-stone-500">{label}</div>
        <div className="text-stone-400">{icon}</div>
      </div>
      <div className="mt-2 flex items-baseline gap-2">
        <div className="text-2xl text-stone-800" style={{ fontFamily: 'Georgia, serif' }}>{big}</div>
      </div>
      <div className="text-xs text-stone-500 mt-0.5">{sub}</div>
      <div className="mt-3 h-1.5 rounded-full overflow-hidden" style={{ background: trackColor }}>
        <div className="h-full transition-all duration-500" style={{ width: `${progress}%`, background: barColor }} />
      </div>
    </div>
  );
}

function ChartCard({ title, subtitle, children, defaultOpen = true }) {
  // Persist collapse state in the app's existing storage, keyed by chart title
  const storageKey = `chart-collapsed:${title}`;
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const [loaded, setLoaded] = useState(false);

  // Load persisted state on mount
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const result = await window.storage.get(storageKey);
        if (mounted && result?.value) {
          setIsOpen(result.value === 'open');
        }
      } catch {
        // No saved preference — keep default
      } finally {
        if (mounted) setLoaded(true);
      }
    })();
    return () => { mounted = false; };
  }, [storageKey]);

  const toggle = () => {
    const next = !isOpen;
    setIsOpen(next);
    // Fire and forget — don't block the UI on storage
    window.storage.set(storageKey, next ? 'open' : 'closed').catch(() => {});
  };

  return (
    <div className="bg-white rounded-2xl border overflow-hidden" style={{ borderColor: '#ece2cd' }}>
      <button
        type="button"
        onClick={toggle}
        className="w-full px-5 pt-5 pb-3 flex items-start gap-3 text-left transition hover:bg-stone-50"
        aria-expanded={isOpen}
      >
        <div className="flex-1 min-w-0">
          <div className="text-sm text-stone-700 font-medium" style={{ fontFamily: 'Georgia, serif' }}>{title}</div>
          <div className="text-xs text-stone-500 mt-0.5">{subtitle}</div>
        </div>
        <div className="text-stone-400 shrink-0 mt-0.5 transition-transform" style={{ transform: isOpen ? 'rotate(0deg)' : 'rotate(-90deg)' }}>
          <ChevronDown size={18} />
        </div>
      </button>
      {isOpen && loaded && (
        <div className="px-5 pb-5">
          {children}
        </div>
      )}
      {isOpen && !loaded && (
        // Keep the chart visible on first paint before storage loads, to avoid a flicker
        <div className="px-5 pb-5">
          {children}
        </div>
      )}
    </div>
  );
}

function EmptyChart({ message }) {
  return (
    <div className="text-center py-12 text-stone-400 italic text-sm" style={{ fontFamily: 'Georgia, serif' }}>
      {message}
    </div>
  );
}

function LegendDot({ color, label }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className="w-2.5 h-2.5 rounded-full" style={{ background: color }} />
      {label}
    </span>
  );
}

function SideBar({ labelA, labelB, countA, countB, colorA, colorB }) {
  const total = countA + countB || 1;
  return (
    <div className="flex-1 flex items-center gap-3">
      <div className="text-xs text-stone-600 min-w-[80px] text-right flex items-center justify-end gap-1.5">
        <span className="w-2 h-2 rounded-full" style={{ background: colorA }} />
        {labelA} · {countA}
      </div>
      <div className="flex-1 h-2 rounded-full overflow-hidden flex" style={{ background: '#f0e8d6' }}>
        <div style={{ width: `${(countA / total) * 100}%`, background: colorA }} />
        <div style={{ width: `${(countB / total) * 100}%`, background: colorB }} />
      </div>
      <div className="text-xs text-stone-600 min-w-[80px] flex items-center gap-1.5">
        {countB} · {labelB}
        <span className="w-2 h-2 rounded-full" style={{ background: colorB }} />
      </div>
    </div>
  );
}

function FilterChip({ active, onClick, children, dotColor }) {
  const theme = useTheme();
  return (
    <button onClick={onClick}
      className="text-xs px-3 py-1.5 rounded-full border transition flex items-center gap-1.5"
      style={active
        ? { background: theme.accent, color: theme.accentText, borderColor: theme.accent }
        : { background: 'white', color: '#7a6c52', borderColor: '#e1d4b3' }}>
      {dotColor && <span className="w-1.5 h-1.5 rounded-full" style={{ background: active ? theme.accentText : dotColor }} />}
      {children}
    </button>
  );
}

function TabButton({ active, onClick, children }) {
  const theme = useTheme();
  return (
    <button onClick={onClick}
      className="pb-3 pt-1 text-sm transition relative flex items-center gap-2"
      style={{ color: active ? theme.accent : '#8a8580', fontWeight: active ? 600 : 400 }}>
      {children}
      {active && <span className="absolute bottom-0 left-0 right-0 h-0.5" style={{ background: theme.accent }} />}
    </button>
  );
}

function QuickAddInput({ onAdd }) {
  const [value, setValue] = useState('');
  const submit = () => { if (value.trim()) { onAdd(value); setValue(''); } };
  return (
    <div className="flex items-center gap-2 mb-3">
      <div className="flex-1 flex items-center gap-2 px-3 py-2 rounded-lg border bg-stone-50" style={{ borderColor: '#e8dec9' }}>
        <Plus size={20} className="text-stone-400" />
        <input value={value} onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
          placeholder="Quick add — type a name and press Enter"
          className="flex-1 bg-transparent border-none outline-none text-sm text-stone-800 placeholder:text-stone-400" />
        {value.trim() && (
          <button onClick={submit} className="text-xs text-stone-500 hover:text-stone-800">
            <ArrowRight size={20} />
          </button>
        )}
      </div>
    </div>
  );
}

function GuestRow({ guest, tiers, settings, selected, onToggleSelect, onEdit, onDelete, onCycleRsvp, onMove }) {
  const theme = useTheme();
  const rsvpStyles = {
    pending: { bg: withAlpha(RSVP_PENDING, 0.3), color: '#7a6c52', label: 'Pending' },
    yes: { bg: withAlpha(RSVP_YES, 0.2), color: '#3f5340', label: 'Yes' },
    no: { bg: withAlpha(RSVP_NO, 0.18), color: '#8c3a37', label: 'No' },
  };
  const s = rsvpStyles[guest.rsvp];
  const head = headcount(guest);
  const sideColor = guest.side === 'a' ? theme.sideA : guest.side === 'b' ? theme.sideB : null;
  const sideLabel = guest.side === 'a' ? settings.sideALabel : guest.side === 'b' ? settings.sideBLabel : null;
  const hasContact = guest.email || guest.phone || guest.address?.street;
  const inv = guest.invitationStatus || {};

  return (
    <div className="py-3 flex items-start gap-3 flex-wrap" style={selected ? { background: theme.accentSoftBg } : {}}>
      <button onClick={onToggleSelect} className="text-stone-500 hover:text-stone-800 transition mt-0.5 shrink-0">
        {selected ? <CheckSquare size={20} style={{ color: theme.accent }} /> : <Square size={20} />}
      </button>
      <button onClick={onCycleRsvp}
        className="text-xs px-2.5 py-1 rounded-full transition hover:opacity-80 min-w-[68px] mt-0.5"
        style={{ background: s.bg, color: s.color, fontWeight: 500 }}
        title="Click to cycle: pending → yes → no">
        {s.label}
      </button>
      {guest.photo && (
        <img src={guest.photo} alt="" className="w-9 h-9 rounded-full object-cover shrink-0 mt-0.5 border" style={{ borderColor: '#e8dec9' }} />
      )}
      <div className="flex-1 min-w-[200px]">
        <div className="flex items-center gap-2 flex-wrap">
          {sideColor && <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: sideColor }} title={sideLabel} />}
          <span className="text-stone-800" style={{ fontFamily: 'Georgia, serif', fontSize: '16px' }}>
            {guest.name || <span className="italic text-stone-400">Unnamed guest</span>}
          </span>
          {guest.weddingPartyRole && (
            <span
              className="text-[10px] px-2 py-0.5 rounded-full flex items-center gap-1"
              style={{
                background: withAlpha(theme.accent, 0.18),
                color: theme.accent,
                border: `1px solid ${withAlpha(theme.accent, 0.4)}`,
                fontWeight: 500,
              }}
              title={`Wedding party role: ${guest.weddingPartyRole}`}
            >
              <Heart size={10} fill={theme.accent} />
              {guest.weddingPartyRole}
            </span>
          )}
          <div className="flex items-center gap-1 ml-1">
            {inv.saveTheDateSent && <span title="Save-the-date sent" className="text-stone-400"><Send size={14} /></span>}
            {inv.inviteSent && <span title="Invitation sent" className="text-stone-400"><Mail size={14} /></span>}
            {inv.thankYouSent && <span title="Thank-you sent" className="text-stone-400"><Heart size={14} fill={theme.accent} stroke={theme.accent} /></span>}
          </div>
        </div>
        <div className="flex items-center gap-3 mt-1 text-xs text-stone-500 flex-wrap">
          {guest.meal && <span className="flex items-center gap-1"><Utensils size={14} /> {guest.meal}</span>}
          {guest.plusOne?.allowed && (
            <span style={{ color: guest.plusOne.rsvp === 'yes' ? theme.accent : '#a89578' }}>
              +1 {guest.plusOne.name && `(${guest.plusOne.name})`} {guest.plusOne.rsvp === 'yes' ? '✓' : guest.plusOne.rsvp === 'no' ? '✗' : ''}
            </span>
          )}
          {(guest.kids?.length > 0) && <span className="flex items-center gap-1"><Baby size={14} /> {guest.kids.length}</span>}
          {guest.accessibility && <span className="flex items-center gap-1" title={guest.accessibility} style={{ color: '#7a6c52' }}><Accessibility size={14} /></span>}
          {guest.dietary && <span className="flex items-center gap-1" title={guest.dietary} style={{ color: '#7a6c52' }}><AlertCircle size={14} /></span>}
          {guest.gift && <span className="flex items-center gap-1" title={`Gift: ${guest.gift}`} style={{ color: '#7a6c52' }}><Gift size={14} /></span>}
        </div>
        {guest.tags && guest.tags.length > 0 && (
          <div className="flex items-center gap-1 mt-1.5 flex-wrap">
            {guest.tags.map((t) => (
              <span key={t} className="text-[10px] px-2 py-0.5 rounded-full"
                style={{ background: tagColor(t) + '40', color: '#5a4f3a', border: `1px solid ${tagColor(t)}80` }}>
                {t}
              </span>
            ))}
          </div>
        )}
        {hasContact && (
          <div className="flex items-center gap-3 mt-1 text-xs text-stone-400 flex-wrap">
            {guest.email && <span>{guest.email}</span>}
            {guest.phone && <span>{guest.phone}</span>}
            {guest.address?.city && (
              <span className="flex items-center gap-1"><MapPin size={14} />{[guest.address.city, guest.address.state].filter(Boolean).join(', ')}</span>
            )}
          </div>
        )}
        {(guest.dietary || guest.accessibility || guest.notes) && (
          <div className="mt-1 text-xs text-stone-500">
            {guest.dietary && <span className="mr-3"><b className="text-stone-600">Dietary:</b> {guest.dietary}</span>}
            {guest.accessibility && <span className="mr-3"><b className="text-stone-600">Access:</b> {guest.accessibility}</span>}
            {guest.notes && <span><b className="text-stone-600">Notes:</b> {guest.notes}</span>}
          </div>
        )}
      </div>
      {head > 0 && <div className="text-xs text-stone-500 italic mt-1">{head} {head === 1 ? 'seat' : 'seats'}</div>}
      {tiers.length > 1 && (
        <select value={guest.tierId} onChange={(e) => onMove(e.target.value)}
          className="text-xs bg-transparent border rounded-full px-2 py-1 text-stone-600 outline-none focus:border-stone-400 mt-1"
          style={{ borderColor: '#e1d4b3' }} title="Move to wave">
          {tiers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
      )}
      <button onClick={onEdit} className="p-1.5 text-stone-400 hover:text-stone-700 transition mt-0.5"><Edit3 size={20} /></button>
      <button onClick={onDelete} className="p-1.5 text-stone-400 hover:text-red-600 transition mt-0.5"><Trash2 size={20} /></button>
    </div>
  );
}

function MealSelect({ value, onChange, options }) {
  const { active, orphans } = mealChoicesFor(options, value);
  return (
    <select
      value={value || '__none__'}
      onChange={(e) => onChange(e.target.value === '__none__' ? '' : e.target.value)}
      className="w-full px-3 py-2 rounded-lg border outline-none focus:border-stone-400 bg-white"
      style={{ borderColor: '#e1d4b3' }}
    >
      <option value="__none__">—</option>
      {active.map((name) => <option key={name} value={name}>{name}</option>)}
      {orphans.length > 0 && (
        <optgroup label="No longer offered">
          {orphans.map((name) => <option key={name} value={name}>{name}</option>)}
        </optgroup>
      )}
    </select>
  );
}

function KidsEditor({ kids, onChange, mealOptions }) {
  const theme = useTheme();
  const [expandedIdx, setExpandedIdx] = useState(null);
  const list = Array.isArray(kids) ? kids : [];

  const addKid = () => {
    const defaultMeal = (mealOptions || []).some((m) => m.name === 'Kids meal') ? 'Kids meal' : '';
    onChange([...list, blankKid({ meal: defaultMeal })]);
    // Auto-collapse any previously open row
    setExpandedIdx(null);
  };
  const updateKid = (i, updates) => {
    onChange(list.map((k, idx) => (idx === i ? { ...k, ...updates } : k)));
  };
  const removeKid = (i) => {
    onChange(list.filter((_, idx) => idx !== i));
    if (expandedIdx === i) setExpandedIdx(null);
  };

  if (list.length === 0) {
    return (
      <button
        type="button"
        onClick={addKid}
        className="flex items-center gap-2 text-sm px-3 py-2 rounded-lg border border-dashed transition hover:bg-stone-50 w-full justify-center"
        style={{ borderColor: '#d6c8ad', color: theme.accent }}
      >
        <Baby size={16} /> Add a child
      </button>
    );
  }

  return (
    <div className="space-y-2">
      {list.map((kid, i) => {
        const hasDetails = (kid.dietary || '').trim() || (kid.accessibility || '').trim();
        const isOpen = expandedIdx === i;
        return (
          <div key={i} className="rounded-lg border bg-white overflow-hidden" style={{ borderColor: '#f0e8d6' }}>
            <div className="flex flex-wrap items-center gap-2 p-2">
              <div className="w-7 h-7 rounded-full flex items-center justify-center shrink-0" style={{ background: '#f0e8d6' }}>
                <Baby size={14} className="text-stone-500" />
              </div>
              <input
                value={kid.name || ''}
                onChange={(e) => updateKid(i, { name: e.target.value })}
                placeholder={`Child ${i + 1} name (optional)`}
                className="flex-1 min-w-[120px] px-2 py-1.5 rounded border outline-none focus:border-stone-400 bg-white text-sm"
                style={{ borderColor: '#e1d4b3' }}
              />
              <div className="min-w-[140px] flex-shrink-0">
                <MealSelect value={kid.meal || ''} onChange={(v) => updateKid(i, { meal: v })} options={mealOptions} />
              </div>
              <button
                type="button"
                onClick={() => setExpandedIdx(isOpen ? null : i)}
                className="flex items-center gap-1 text-[11px] px-2 py-1 rounded-full border transition hover:bg-stone-50 shrink-0"
                style={{
                  borderColor: hasDetails ? theme.accent : '#e1d4b3',
                  color: hasDetails ? theme.accent : '#7a6c52',
                  background: hasDetails ? withAlpha(theme.accent, 0.08) : 'white',
                }}
                title={hasDetails ? 'Has dietary or accessibility notes' : 'Add dietary or accessibility notes'}
              >
                {hasDetails && <AlertCircle size={12} />}
                {isOpen ? 'Hide' : hasDetails ? 'Edit needs' : 'Add needs'}
                {isOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
              </button>
              <button
                type="button"
                onClick={() => removeKid(i)}
                className="text-stone-400 hover:text-red-600 transition p-1.5 shrink-0"
                title="Remove child"
              >
                <X size={18} />
              </button>
            </div>
            {isOpen && (
              <div className="px-3 pb-3 pt-1 border-t space-y-2" style={{ borderColor: '#f3ebd9', background: '#fbf7ee' }}>
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-stone-500 mb-1 flex items-center gap-1">
                    <AlertCircle size={12} /> Dietary restrictions
                  </div>
                  <input
                    value={kid.dietary || ''}
                    onChange={(e) => updateKid(i, { dietary: e.target.value })}
                    placeholder="e.g. nut allergy, dairy-free"
                    className="w-full px-2 py-1.5 rounded border outline-none focus:border-stone-400 bg-white text-sm"
                    style={{ borderColor: '#e1d4b3' }}
                  />
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-stone-500 mb-1 flex items-center gap-1">
                    <Accessibility size={12} /> Accessibility needs
                  </div>
                  <input
                    value={kid.accessibility || ''}
                    onChange={(e) => updateKid(i, { accessibility: e.target.value })}
                    placeholder="e.g. high chair, stroller access"
                    className="w-full px-2 py-1.5 rounded border outline-none focus:border-stone-400 bg-white text-sm"
                    style={{ borderColor: '#e1d4b3' }}
                  />
                </div>
              </div>
            )}
          </div>
        );
      })}
      <button
        type="button"
        onClick={addKid}
        className="flex items-center gap-2 text-sm px-3 py-1.5 rounded-full border transition hover:shadow-sm"
        style={{ borderColor: '#d6c8ad', color: theme.accent, background: 'white' }}
      >
        <Plus size={16} /> Add another child
      </button>
    </div>
  );
}

function GuestModal({ guest, tiers, settings, existingTags, onSaveTag, onSave, onClose }) {
  const theme = useTheme();
  const [g, setG] = useState({
    ...blankGuest(guest.tierId), ...guest,
    plusOne: { ...(guest.plusOne || blankGuest().plusOne) },
    address: { ...(guest.address || blankGuest().address) },
    invitationStatus: { ...(guest.invitationStatus || blankGuest().invitationStatus) },
    tags: guest.tags || [],
  });

  const set = (key, val) => setG((p) => ({ ...p, [key]: val }));
  const setPlus = (key, val) => setG((p) => ({ ...p, plusOne: { ...p.plusOne, [key]: val } }));
  const setAddr = (key, val) => setG((p) => ({ ...p, address: { ...p.address, [key]: val } }));
  const setInv = (key, val) => setG((p) => ({ ...p, invitationStatus: { ...p.invitationStatus, [key]: val } }));

  return (
    <ModalShell onClose={onClose} title={guest.id ? 'Edit guest' : 'Add guest'}>
      <div className="space-y-5">
        <Section title="Basics">
          <Field label="Name">
            <input autoFocus value={g.name} onChange={(e) => set('name', e.target.value)} placeholder="Full name"
              className="w-full px-3 py-2 rounded-lg border outline-none focus:border-stone-400 bg-white"
              style={{ borderColor: '#e1d4b3' }} />
          </Field>
          <Field label="Photo (optional)">
            <PhotoPicker photo={g.photo} onChange={(photo) => set('photo', photo)} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Wave">
              <select value={g.tierId} onChange={(e) => set('tierId', e.target.value)}
                className="w-full px-3 py-2 rounded-lg border outline-none focus:border-stone-400 bg-white"
                style={{ borderColor: '#e1d4b3' }}>
                {tiers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </Field>
            <Field label="Side">
              <select value={g.side} onChange={(e) => set('side', e.target.value)}
                className="w-full px-3 py-2 rounded-lg border outline-none focus:border-stone-400 bg-white"
                style={{ borderColor: '#e1d4b3' }}>
                <option value="">Unspecified</option>
                <option value="a">{settings.sideALabel}</option>
                <option value="b">{settings.sideBLabel}</option>
              </select>
            </Field>
          </div>
          <Field label="Tags — define the guest's circle (used in seating chart too)">
            <TagInput value={g.tags} onChange={(tags) => set('tags', tags)} suggestions={existingTags} onSaveTag={onSaveTag} />
          </Field>
        </Section>

        <Section title="RSVP & meal">
          <div className="grid grid-cols-2 gap-3">
            <Field label="RSVP">
              <select value={g.rsvp} onChange={(e) => set('rsvp', e.target.value)}
                className="w-full px-3 py-2 rounded-lg border outline-none focus:border-stone-400 bg-white"
                style={{ borderColor: '#e1d4b3' }}>
                <option value="pending">Pending</option>
                <option value="yes">Attending</option>
                <option value="no">Declined</option>
              </select>
            </Field>
            <Field label="Meal preference">
              <MealSelect value={g.meal} onChange={(v) => set('meal', v)} options={settings.mealOptions} />
            </Field>
          </div>
          <Field label="Children (each gets their own seat and meal)">
            <KidsEditor kids={g.kids} onChange={(kids) => set('kids', kids)} mealOptions={settings.mealOptions} />
          </Field>
        </Section>

        <div className="rounded-lg border p-3" style={{ borderColor: '#e8dec9', background: '#fbf7ee' }}>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={g.plusOne.allowed}
              onChange={(e) => setPlus('allowed', e.target.checked)} className="rounded" />
            <span className="text-sm font-medium text-stone-700">Allow a plus one</span>
          </label>
          {g.plusOne.allowed && (
            <div className="mt-3 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <Field label="Plus-one name">
                  <input value={g.plusOne.name} onChange={(e) => setPlus('name', e.target.value)} placeholder="Optional"
                    className="w-full px-3 py-2 rounded-lg border outline-none focus:border-stone-400 bg-white"
                    style={{ borderColor: '#e1d4b3' }} />
                </Field>
                <Field label="Plus-one RSVP">
                  <select value={g.plusOne.rsvp} onChange={(e) => setPlus('rsvp', e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border outline-none focus:border-stone-400 bg-white"
                    style={{ borderColor: '#e1d4b3' }}>
                    <option value="pending">Pending</option>
                    <option value="yes">Attending</option>
                    <option value="no">Declined</option>
                  </select>
                </Field>
              </div>
              <Field label="Plus-one meal">
                <MealSelect value={g.plusOne.meal} onChange={(v) => setPlus('meal', v)} options={settings.mealOptions} />
              </Field>
            </div>
          )}
        </div>

        <Section title="Contact & address">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Email">
              <input type="email" value={g.email} onChange={(e) => set('email', e.target.value)} placeholder="name@email.com"
                className="w-full px-3 py-2 rounded-lg border outline-none focus:border-stone-400 bg-white"
                style={{ borderColor: '#e1d4b3' }} />
            </Field>
            <Field label="Phone">
              <input value={g.phone} onChange={(e) => set('phone', e.target.value)} placeholder="(555) 123-4567"
                className="w-full px-3 py-2 rounded-lg border outline-none focus:border-stone-400 bg-white"
                style={{ borderColor: '#e1d4b3' }} />
            </Field>
          </div>
          <Field label="Street address">
            <input value={g.address.street} onChange={(e) => setAddr('street', e.target.value)} placeholder="123 Main St, Apt 4"
              className="w-full px-3 py-2 rounded-lg border outline-none focus:border-stone-400 bg-white"
              style={{ borderColor: '#e1d4b3' }} />
          </Field>
          <div className="grid grid-cols-3 gap-3">
            <Field label="City">
              <input value={g.address.city} onChange={(e) => setAddr('city', e.target.value)}
                className="w-full px-3 py-2 rounded-lg border outline-none focus:border-stone-400 bg-white"
                style={{ borderColor: '#e1d4b3' }} />
            </Field>
            <Field label="State">
              <input value={g.address.state} onChange={(e) => setAddr('state', e.target.value)}
                className="w-full px-3 py-2 rounded-lg border outline-none focus:border-stone-400 bg-white"
                style={{ borderColor: '#e1d4b3' }} />
            </Field>
            <Field label="Zip">
              <input value={g.address.zip} onChange={(e) => setAddr('zip', e.target.value)}
                className="w-full px-3 py-2 rounded-lg border outline-none focus:border-stone-400 bg-white"
                style={{ borderColor: '#e1d4b3' }} />
            </Field>
          </div>
          <Field label="Formal salutation (how their envelope should be addressed)">
            <input value={g.formalSalutation} onChange={(e) => set('formalSalutation', e.target.value)}
              placeholder="Mr. and Mrs. John Smith"
              className="w-full px-3 py-2 rounded-lg border outline-none focus:border-stone-400 bg-white"
              style={{ borderColor: '#e1d4b3' }} />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-1">
            <label className="flex items-center gap-2 text-sm text-stone-700 cursor-pointer">
              <input type="checkbox" checked={!!g.accommodationNeeded}
                onChange={(e) => set('accommodationNeeded', e.target.checked)} className="rounded" />
              Needs accommodation
            </label>
            {g.accommodationNeeded && (
              <>
                <Field label="Arrival">
                  <input type="date" value={g.arrivalDate || ''} onChange={(e) => set('arrivalDate', e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border outline-none focus:border-stone-400 bg-white"
                    style={{ borderColor: '#e1d4b3' }} />
                </Field>
                <Field label="Departure">
                  <input type="date" value={g.departureDate || ''} onChange={(e) => set('departureDate', e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border outline-none focus:border-stone-400 bg-white"
                    style={{ borderColor: '#e1d4b3' }} />
                </Field>
              </>
            )}
          </div>
        </Section>

        <Section title="Wedding party & fun details">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Wedding party role (optional)">
              <select value={g.weddingPartyRole || ''} onChange={(e) => set('weddingPartyRole', e.target.value)}
                className="w-full px-3 py-2 rounded-lg border outline-none focus:border-stone-400 bg-white"
                style={{ borderColor: '#e1d4b3' }}>
                <option value="">— No role —</option>
                {WEDDING_PARTY_ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
            </Field>
            <Field label="Song request">
              <input value={g.songRequest || ''} onChange={(e) => set('songRequest', e.target.value)}
                placeholder="e.g. Dancing Queen — ABBA"
                className="w-full px-3 py-2 rounded-lg border outline-none focus:border-stone-400 bg-white"
                style={{ borderColor: '#e1d4b3' }} />
            </Field>
          </div>
        </Section>

        <Section title="Invitation tracking">
          <div className="grid grid-cols-3 gap-2">
            <CheckCard checked={g.invitationStatus.saveTheDateSent} onChange={(v) => setInv('saveTheDateSent', v)}
              label="Save-the-date sent" icon={<Send size={20} />} />
            <CheckCard checked={g.invitationStatus.inviteSent} onChange={(v) => setInv('inviteSent', v)}
              label="Invitation sent" icon={<Mail size={20} />} />
            <CheckCard checked={g.invitationStatus.thankYouSent} onChange={(v) => setInv('thankYouSent', v)}
              label="Thank-you sent" icon={<Heart size={20} />} />
          </div>
          <Field label="Gift received">
            <input value={g.gift} onChange={(e) => set('gift', e.target.value)} placeholder="e.g. cash gift, KitchenAid mixer"
              className="w-full px-3 py-2 rounded-lg border outline-none focus:border-stone-400 bg-white"
              style={{ borderColor: '#e1d4b3' }} />
          </Field>
        </Section>

        <Section title="Special considerations">
          <Field label="Dietary restrictions">
            <input value={g.dietary} onChange={(e) => set('dietary', e.target.value)} placeholder="e.g. nut allergy, gluten-free"
              className="w-full px-3 py-2 rounded-lg border outline-none focus:border-stone-400 bg-white"
              style={{ borderColor: '#e1d4b3' }} />
          </Field>
          <Field label="Accessibility needs">
            <input value={g.accessibility} onChange={(e) => set('accessibility', e.target.value)} placeholder="e.g. wheelchair access"
              className="w-full px-3 py-2 rounded-lg border outline-none focus:border-stone-400 bg-white"
              style={{ borderColor: '#e1d4b3' }} />
          </Field>
          <Field label="Notes">
            <textarea value={g.notes} onChange={(e) => set('notes', e.target.value)} placeholder="Anything else to remember" rows={2}
              className="w-full px-3 py-2 rounded-lg border outline-none focus:border-stone-400 bg-white resize-none"
              style={{ borderColor: '#e1d4b3' }} />
          </Field>
        </Section>
      </div>

      <div className="mt-6 flex justify-end gap-2 sticky bottom-0 bg-white pt-3 border-t" style={{ borderColor: '#f3ebd9' }}>
        <button onClick={onClose} className="px-4 py-2 rounded-lg text-stone-600 hover:bg-stone-100 transition text-sm">
          Cancel
        </button>
        <button onClick={() => g.name.trim() && onSave(g)} disabled={!g.name.trim()}
          className="px-5 py-2 rounded-lg text-sm transition hover:opacity-90 disabled:opacity-40 flex items-center gap-2"
          style={{ background: theme.accent, color: theme.accentText }}>
          <Save size={20} /> Save guest
        </button>
      </div>
    </ModalShell>
  );
}

function Section({ title, children }) {
  return (
    <div>
      <div className="text-[11px] uppercase tracking-widest text-stone-400 mb-2 pl-0.5">{title}</div>
      <div className="space-y-3">{children}</div>
    </div>
  );
}

function CheckCard({ checked, onChange, label, icon }) {
  const theme = useTheme();
  return (
    <button onClick={() => onChange(!checked)}
      className="flex flex-col items-start gap-1 p-2.5 rounded-lg border transition text-left"
      style={checked
        ? { background: theme.accent, color: theme.accentText, borderColor: theme.accent }
        : { background: 'white', color: '#7a6c52', borderColor: '#e1d4b3' }}>
      <div className="flex items-center gap-1.5">{checked ? <Check size={20} /> : icon}</div>
      <span className="text-[11px] leading-tight">{label}</span>
    </button>
  );
}

function TagInput({ value, onChange, suggestions, onSaveTag }) {
  const [input, setInput] = useState('');
  const [showSuggest, setShowSuggest] = useState(false);

  const add = (tag) => {
    const t = tag.trim();
    if (t && !value.includes(t)) {
      onChange([...value, t]);
      if (onSaveTag) onSaveTag(t);
    }
    setInput('');
  };
  const remove = (tag) => onChange(value.filter((t) => t !== tag));
  const filteredSuggestions = suggestions.filter(
    (s) => !value.includes(s) && s.toLowerCase().includes(input.toLowerCase())
  );

  return (
    <div>
      <div className="flex items-center gap-1 flex-wrap p-2 rounded-lg border bg-white min-h-[42px]"
        style={{ borderColor: '#e1d4b3' }}>
        {value.map((tag) => (
          <span key={tag} className="text-xs px-2 py-1 rounded-full flex items-center gap-1"
            style={{ background: tagColor(tag) + '40', color: '#5a4f3a', border: `1px solid ${tagColor(tag)}80` }}>
            {tag}
            <button onClick={() => remove(tag)} className="hover:text-red-600 transition"><X size={14} /></button>
          </span>
        ))}
        <input value={input} onChange={(e) => setInput(e.target.value)}
          onFocus={() => setShowSuggest(true)}
          onBlur={() => setTimeout(() => setShowSuggest(false), 150)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); add(input); }
            if (e.key === 'Backspace' && !input && value.length) remove(value[value.length - 1]);
          }}
          placeholder={value.length === 0 ? 'Add a tag and press Enter' : ''}
          className="bg-transparent border-none outline-none text-sm flex-1 min-w-[100px] text-stone-800" />
      </div>
      {showSuggest && filteredSuggestions.length > 0 && (
        <div className="mt-1 p-2 bg-white border rounded-lg flex flex-wrap gap-1 shadow-sm" style={{ borderColor: '#e1d4b3' }}>
          {filteredSuggestions.slice(0, 12).map((s) => (
            <button key={s} onMouseDown={(e) => e.preventDefault()} onClick={() => add(s)}
              className="text-xs px-2 py-1 rounded-full transition hover:opacity-80"
              style={{ background: tagColor(s) + '30', color: '#5a4f3a' }}>
              + {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ImportModal({ tier, onImport, onClose }) {
  const theme = useTheme();
  const [text, setText] = useState('');
  const count = text.split(/\r?\n/).map((s) => s.trim()).filter(Boolean).length;
  return (
    <ModalShell onClose={onClose} title={`Add guests to ${tier.name}`}>
      <p className="text-sm text-stone-600 mb-3">Paste a list of names, one per line. You can fill in their details after.</p>
      <textarea autoFocus value={text} onChange={(e) => setText(e.target.value)} rows={10}
        placeholder={`Aunt Susan\nMaria & Luis Vega\nDr. Patel\n...`}
        className="w-full px-3 py-2 rounded-lg border outline-none focus:border-stone-400 bg-white resize-none font-mono text-sm"
        style={{ borderColor: '#e1d4b3' }} />
      <div className="mt-3 text-xs text-stone-500">
        {count > 0 ? `${count} ${count === 1 ? 'name' : 'names'} ready to add` : 'Type or paste names above'}
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <button onClick={onClose} className="px-4 py-2 rounded-lg text-stone-600 hover:bg-stone-100 transition text-sm">Cancel</button>
        <button onClick={() => count > 0 && onImport(text)} disabled={count === 0}
          className="px-5 py-2 rounded-lg text-sm transition hover:opacity-90 disabled:opacity-40 flex items-center gap-2"
          style={{ background: theme.accent, color: theme.accentText }}>
          <ArrowRight size={20} /> Add {count > 0 ? count : ''} {count === 1 ? 'guest' : 'guests'}
        </button>
      </div>
    </ModalShell>
  );
}

// ====== CSV Import Modal ======
// Two-stage flow: (1) drop file or paste CSV → parse + auto-detect mappings,
// (2) review/override column mappings + pick default tier → import.
function CsvImportModal({ tiers, onImport, onClose }) {
  const theme = useTheme();
  const fileInputRef = useRef(null);

  const [rawText, setRawText] = useState('');
  const [parsed, setParsed] = useState(null); // { headers, rows }
  const [mappings, setMappings] = useState([]); // array same length as headers
  const [defaultTierId, setDefaultTierId] = useState(tiers[0]?.id || '');
  const [errorMsg, setErrorMsg] = useState('');
  const [importResult, setImportResult] = useState(null); // { imported, skipped, createdTiers }
  const [hasHeaderRow, setHasHeaderRow] = useState(true);

  const parseAndPrep = (text) => {
    setErrorMsg('');
    try {
      const rows = parseCSV(text);
      if (rows.length === 0) {
        setErrorMsg('No rows found. Make sure the file is a valid CSV.');
        setParsed(null);
        return;
      }
      const cleanRows = rows.filter((r) => r.some((cell) => cell && cell.trim() !== ''));
      if (cleanRows.length === 0) {
        setErrorMsg('No non-empty rows found.');
        setParsed(null);
        return;
      }

      const headers = hasHeaderRow ? cleanRows[0] : cleanRows[0].map((_, i) => `Column ${i + 1}`);
      const dataRows = hasHeaderRow ? cleanRows.slice(1) : cleanRows;

      // Auto-detect column mappings
      const detected = headers.map((h) => autoDetectField(h));

      setParsed({ headers, rows: dataRows });
      setMappings(detected);
    } catch (err) {
      console.error('CSV parse failed:', err);
      setErrorMsg('Could not parse CSV. Check the file is valid.');
      setParsed(null);
    }
  };

  const handleFile = async (file) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.csv') && !file.type.includes('csv') && !file.type.includes('text')) {
      setErrorMsg('Please choose a .csv file.');
      return;
    }
    try {
      const text = await file.text();
      setRawText(text);
      parseAndPrep(text);
    } catch (err) {
      console.error('Read failed:', err);
      setErrorMsg('Could not read the file.');
    }
  };

  // Re-parse when toggling header row state, if we already have text
  useEffect(() => {
    if (rawText) parseAndPrep(rawText);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasHeaderRow]);

  const updateMapping = (idx, value) => {
    setMappings((m) => m.map((v, i) => (i === idx ? value : v)));
  };

  // Validation: must have at least a name column mapped
  const nameColIdx = mappings.findIndex((m) => m === 'name');
  const hasNameMapping = nameColIdx !== -1;
  // Count rows that would actually create a guest (have a non-empty name column)
  const validRowCount = parsed && hasNameMapping
    ? parsed.rows.filter((r) => (r[nameColIdx] || '').trim() !== '').length
    : 0;

  const doImport = () => {
    if (!parsed || !hasNameMapping) return;
    const result = onImport({
      headers: parsed.headers,
      mappings,
      dataRows: parsed.rows,
      defaultTierId,
    });
    if (result) setImportResult(result);
    // Modal closes from inside onImport via setShowCsvImport(false), but if for some reason
    // we want a confirmation moment, importResult flash would show. Keep it simple — let
    // the parent close on success.
  };

  // ===== Success state =====
  if (importResult) {
    return (
      <ModalShell onClose={onClose} title="Import complete" maxWidth="md">
        <div className="text-center py-4">
          <div className="w-14 h-14 rounded-full mx-auto mb-3 flex items-center justify-center"
            style={{ background: theme.accentSoftBg }}>
            <Check size={28} style={{ color: theme.accent }} />
          </div>
          <div className="text-stone-800 mb-1" style={{ fontFamily: 'Georgia, serif', fontSize: 18 }}>
            Imported {importResult.imported} {importResult.imported === 1 ? 'guest' : 'guests'}
          </div>
          {importResult.skipped > 0 && (
            <div className="text-sm text-stone-500">{importResult.skipped} {importResult.skipped === 1 ? 'row was' : 'rows were'} skipped (missing name)</div>
          )}
          {importResult.createdTiers > 0 && (
            <div className="text-sm text-stone-500">{importResult.createdTiers} new {importResult.createdTiers === 1 ? 'wave' : 'waves'} created</div>
          )}
        </div>
        <div className="flex justify-end">
          <button onClick={onClose} className="px-5 py-2 rounded-lg text-sm transition hover:opacity-90"
            style={{ background: theme.accent, color: theme.accentText }}>
            Done
          </button>
        </div>
      </ModalShell>
    );
  }

  // ===== Stage 1: file input or paste, no parsed data yet =====
  if (!parsed) {
    return (
      <ModalShell onClose={onClose} title="Import guests from CSV" maxWidth="lg">
        <p className="text-sm text-stone-600 mb-4">
          Upload a .csv file or paste the contents below. Most spreadsheet exports work — including this app's own CSV export.
        </p>

        <div
          className="rounded-xl border-2 border-dashed p-6 mb-4 text-center transition cursor-pointer hover:bg-stone-50"
          style={{ borderColor: '#d6c8ad' }}
          onClick={() => fileInputRef.current?.click()}
          onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; }}
          onDrop={(e) => {
            e.preventDefault();
            const file = e.dataTransfer.files?.[0];
            if (file) handleFile(file);
          }}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            style={{ display: 'none' }}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleFile(file);
              e.target.value = '';
            }}
          />
          <FileText size={36} className="mx-auto text-stone-400 mb-2" />
          <div className="text-sm text-stone-700 font-medium">
            Click to choose a CSV file
          </div>
          <div className="text-xs text-stone-500 mt-1">or drag and drop here</div>
        </div>

        <div className="text-sm text-stone-500 italic text-center my-2">— or paste raw CSV text —</div>

        <textarea
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          rows={6}
          placeholder={`Name,Email,Wave,Tags\nMaya Patel,maya@example.com,Wave 1,Bridal party\n...`}
          className="w-full px-3 py-2 rounded-lg border outline-none focus:border-stone-400 bg-white resize-none font-mono text-xs"
          style={{ borderColor: '#e1d4b3' }}
        />

        <label className="flex items-center gap-2 mt-3 text-sm text-stone-700 cursor-pointer">
          <input type="checkbox" checked={hasHeaderRow} onChange={(e) => setHasHeaderRow(e.target.checked)} />
          First row contains column headers
        </label>

        {errorMsg && (
          <div className="mt-3 p-3 rounded-lg text-sm flex items-start gap-2" style={{ background: '#fef0ee', color: '#8c3a37' }}>
            <AlertCircle size={16} className="shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="mt-5 flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 rounded-lg text-stone-600 hover:bg-stone-100 transition text-sm">
            Cancel
          </button>
          <button
            onClick={() => parseAndPrep(rawText)}
            disabled={!rawText.trim()}
            className="px-5 py-2 rounded-lg text-sm transition hover:opacity-90 disabled:opacity-40 flex items-center gap-2"
            style={{ background: theme.accent, color: theme.accentText }}
          >
            <ArrowRight size={20} /> Parse CSV
          </button>
        </div>
      </ModalShell>
    );
  }

  // ===== Stage 2: parsed — show mapping UI + preview =====
  return (
    <ModalShell onClose={onClose} title="Map columns to fields" maxWidth="xl">
      <p className="text-sm text-stone-600 mb-4">
        Review how each column from your CSV maps to a guest field.
        Auto-detected — adjust any that look wrong.
        Found <b className="text-stone-800">{parsed.rows.length}</b> rows.
      </p>

      {/* Default tier picker */}
      <div className="bg-stone-50 rounded-xl border p-3 mb-4" style={{ borderColor: '#ece2cd' }}>
        <label className="block text-xs text-stone-500 mb-1.5">
          Default wave for guests without a wave column
        </label>
        <select
          value={defaultTierId}
          onChange={(e) => setDefaultTierId(e.target.value)}
          className="w-full px-3 py-2 rounded-lg border outline-none focus:border-stone-400 bg-white text-sm"
          style={{ borderColor: '#e1d4b3' }}
        >
          {tiers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        {mappings.includes('tier') && (
          <div className="text-xs text-stone-500 italic mt-2 flex items-start gap-1.5">
            <Info size={12} className="shrink-0 mt-0.5" />
            <span>You've mapped a wave column. Rows with a recognized wave name will go there; unrecognized names will create new waves; empty values use the default.</span>
          </div>
        )}
      </div>

      {/* Column mappings */}
      <div className="bg-white rounded-xl border overflow-hidden mb-4" style={{ borderColor: '#ece2cd' }}>
        <div className="px-4 py-2 text-xs font-medium text-stone-600 bg-stone-50 border-b grid grid-cols-2 gap-3" style={{ borderColor: '#ece2cd' }}>
          <div>Your CSV column</div>
          <div>Maps to</div>
        </div>
        <div className="max-h-[280px] overflow-y-auto">
          {parsed.headers.map((header, i) => {
            const sample = parsed.rows[0]?.[i] || '';
            return (
              <div key={i} className="px-4 py-2.5 border-b grid grid-cols-2 gap-3 items-center hover:bg-stone-50" style={{ borderColor: '#f3ebd9' }}>
                <div className="min-w-0">
                  <div className="text-sm text-stone-800 font-medium truncate" title={header}>{header || <em className="text-stone-400">(empty)</em>}</div>
                  {sample && <div className="text-xs text-stone-400 italic truncate" title={sample}>e.g. {sample}</div>}
                </div>
                <select
                  value={mappings[i] || ''}
                  onChange={(e) => updateMapping(i, e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded border outline-none focus:border-stone-400 bg-white text-sm"
                  style={{
                    borderColor: '#e1d4b3',
                    color: mappings[i] ? '#3f3f3f' : '#a8a59f',
                    fontStyle: mappings[i] ? 'normal' : 'italic',
                  }}
                >
                  {CSV_TARGET_FIELDS.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
                </select>
              </div>
            );
          })}
        </div>
      </div>

      {/* Preview of first 3 rows */}
      {hasNameMapping && (
        <div className="text-xs text-stone-500 mb-2 flex items-center gap-1.5">
          <Info size={12} />
          <span>Preview of first 3 rows after mapping:</span>
        </div>
      )}
      {hasNameMapping && parsed.rows.slice(0, 3).map((row, ri) => {
        const previewFields = {};
        mappings.forEach((m, ci) => {
          if (m && row[ci]) previewFields[m] = row[ci];
        });
        if (!previewFields.name) return null;
        return (
          <div key={ri} className="bg-stone-50 rounded-lg border p-3 mb-2 text-sm" style={{ borderColor: '#ece2cd' }}>
            <div className="font-medium text-stone-800" style={{ fontFamily: 'Georgia, serif' }}>{previewFields.name}</div>
            <div className="text-xs text-stone-600 mt-1 flex flex-wrap gap-x-3 gap-y-1">
              {previewFields.email && <span>📧 {previewFields.email}</span>}
              {previewFields.phone && <span>📱 {previewFields.phone}</span>}
              {(previewFields.city || previewFields.state) && <span>📍 {[previewFields.city, previewFields.state].filter(Boolean).join(', ')}</span>}
              {previewFields.rsvp && <span>RSVP: {normalizeRsvp(previewFields.rsvp)}</span>}
              {previewFields.tier && <span>Wave: {previewFields.tier}</span>}
              {previewFields.tags && <span>Tags: {previewFields.tags}</span>}
            </div>
          </div>
        );
      })}

      {!hasNameMapping && (
        <div className="p-3 rounded-lg text-sm flex items-start gap-2 mb-3" style={{ background: '#fef0ee', color: '#8c3a37' }}>
          <AlertCircle size={16} className="shrink-0 mt-0.5" />
          <span>Map at least one column to <b>Name</b> — that's the only required field.</span>
        </div>
      )}

      <div className="mt-5 flex justify-between items-center gap-2">
        <button
          onClick={() => { setParsed(null); setMappings([]); }}
          className="px-4 py-2 rounded-lg text-stone-600 hover:bg-stone-100 transition text-sm flex items-center gap-2"
        >
          <ChevronRight size={16} className="rotate-180" /> Back to upload
        </button>
        <div className="flex gap-2">
          <button onClick={onClose} className="px-4 py-2 rounded-lg text-stone-600 hover:bg-stone-100 transition text-sm">
            Cancel
          </button>
          <button
            onClick={doImport}
            disabled={!hasNameMapping || validRowCount === 0}
            className="px-5 py-2 rounded-lg text-sm transition hover:opacity-90 disabled:opacity-40 flex items-center gap-2"
            style={{ background: theme.accent, color: theme.accentText }}
          >
            <Upload size={18} /> Import {validRowCount} {validRowCount === 1 ? 'guest' : 'guests'}
          </button>
        </div>
      </div>
    </ModalShell>
  );
}

function MealOptionsEditor({ options, onChange }) {
  const theme = useTheme();

  const updateOption = (id, updates) => {
    onChange(options.map((o) => (o.id === id ? { ...o, ...updates } : o)));
  };
  const removeOption = (id) => {
    onChange(options.filter((o) => o.id !== id));
  };
  const addOption = () => {
    const palette = ['#b89968', '#8c5240', '#6b8aa8', '#5a6d57', '#7a8a4f', '#c8b88a', '#a89578', '#8a7fa0', '#c8a890'];
    const used = new Set(options.map((o) => o.color.toLowerCase()));
    const nextColor = palette.find((c) => !used.has(c.toLowerCase())) || palette[0];
    onChange([
      ...options,
      { id: newId('meal'), name: '', color: nextColor },
    ]);
  };

  return (
    <div className="space-y-2">
      {options.length === 0 && (
        <div className="text-center py-4 text-stone-400 italic text-xs" style={{ fontFamily: 'Georgia, serif' }}>
          No meal options — guests won't have a meal field to choose
        </div>
      )}
      {options.map((opt) => (
        <div key={opt.id} className="flex items-center gap-2 p-2 rounded-lg border bg-white" style={{ borderColor: '#f0e8d6' }}>
          <label
            className="block w-8 h-8 rounded-full border-2 cursor-pointer shrink-0 relative overflow-hidden hover:scale-105 transition"
            style={{ background: opt.color, borderColor: '#e8dec9' }}
            title="Click to change color"
          >
            <input
              type="color"
              value={opt.color}
              onChange={(e) => updateOption(opt.id, { color: e.target.value })}
              className="absolute inset-0 opacity-0 cursor-pointer"
            />
          </label>
          <input
            value={opt.name}
            onChange={(e) => updateOption(opt.id, { name: e.target.value })}
            placeholder="Meal name (e.g., Pasta)"
            className="flex-1 px-3 py-1.5 rounded-lg border outline-none focus:border-stone-400 bg-white text-sm"
            style={{ borderColor: '#e1d4b3' }}
          />
          <button
            type="button"
            onClick={() => removeOption(opt.id)}
            className="text-stone-400 hover:text-red-600 transition p-1.5"
            title="Delete meal option"
          >
            <Trash2 size={18} />
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={addOption}
        className="flex items-center gap-2 text-sm px-3 py-2 rounded-full border transition hover:shadow-sm"
        style={{ borderColor: '#d6c8ad', color: theme.accent, background: 'white' }}
      >
        <Plus size={16} /> Add meal option
      </button>
    </div>
  );
}

function SettingsModal({ settings, onSave, onLoadSample, onClose }) {
  const theme = useTheme();
  const [s, setS] = useState({ ...settings });
  return (
    <ModalShell onClose={onClose} title="Wedding settings">
      <div className="space-y-5">
        <Section title="Wedding details">
          <Field label="Couple names / wedding title">
            <input value={s.coupleNames} onChange={(e) => setS({ ...s, coupleNames: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border outline-none focus:border-stone-400 bg-white"
              style={{ borderColor: '#e1d4b3' }} />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Wedding date">
              <input type="date" value={s.weddingDateISO || ''}
                onChange={(e) => setS({ ...s, weddingDateISO: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border outline-none focus:border-stone-400 bg-white"
                style={{ borderColor: '#e1d4b3' }} />
            </Field>
            <Field label="RSVP deadline">
              <input type="date" value={s.rsvpDeadline || ''}
                onChange={(e) => setS({ ...s, rsvpDeadline: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border outline-none focus:border-stone-400 bg-white"
                style={{ borderColor: '#e1d4b3' }} />
            </Field>
          </div>
          <Field label="Venue or location">
            <input value={s.venue || ''} onChange={(e) => setS({ ...s, venue: e.target.value })}
              placeholder="e.g. Big Sur · The Old Barn · Maui"
              className="w-full px-3 py-2 rounded-lg border outline-none focus:border-stone-400 bg-white"
              style={{ borderColor: '#e1d4b3' }} />
          </Field>
          {(s.weddingDateISO || s.venue) && (
            <div className="text-xs text-stone-500 -mt-1 flex items-start gap-1.5">
              <Info size={13} className="shrink-0 mt-0.5" />
              <span>
                Will display as: <span className="italic text-stone-700">{composeDateDisplay(s) || 'nothing'}</span>
              </span>
            </div>
          )}
        </Section>

        <Section title="Wedding colors — match your palette">
          <Field label="Accent color (used throughout the app)">
            <div className="flex items-center gap-3">
              <label className="block w-10 h-10 rounded-full border-2 cursor-pointer shrink-0 relative overflow-hidden hover:scale-105 transition"
                style={{ background: s.accentColor, borderColor: '#e8dec9' }}>
                <input type="color" value={s.accentColor} onChange={(e) => setS({ ...s, accentColor: e.target.value })}
                  className="absolute inset-0 opacity-0 cursor-pointer" />
                <Palette size={14} className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none"
                  style={{ color: textOn(s.accentColor) }} />
              </label>
              <input value={s.accentColor} onChange={(e) => setS({ ...s, accentColor: e.target.value })}
                className="px-3 py-2 rounded-lg border outline-none focus:border-stone-400 bg-white text-sm font-mono w-28"
                style={{ borderColor: '#e1d4b3' }} />
              <span className="text-xs text-stone-500">Buttons, tabs, primary actions</span>
            </div>
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label={`${s.sideALabel} color`}>
              <div className="flex items-center gap-2">
                <label className="block w-9 h-9 rounded-full border-2 cursor-pointer shrink-0 hover:scale-105 transition"
                  style={{ background: s.sideAColor, borderColor: '#e8dec9' }}>
                  <input type="color" value={s.sideAColor} onChange={(e) => setS({ ...s, sideAColor: e.target.value })}
                    className="opacity-0 w-full h-full cursor-pointer" />
                </label>
                <input value={s.sideAColor} onChange={(e) => setS({ ...s, sideAColor: e.target.value })}
                  className="flex-1 min-w-0 px-3 py-2 rounded-lg border outline-none focus:border-stone-400 bg-white text-sm font-mono"
                  style={{ borderColor: '#e1d4b3' }} />
              </div>
            </Field>
            <Field label={`${s.sideBLabel} color`}>
              <div className="flex items-center gap-2">
                <label className="block w-9 h-9 rounded-full border-2 cursor-pointer shrink-0 hover:scale-105 transition"
                  style={{ background: s.sideBColor, borderColor: '#e8dec9' }}>
                  <input type="color" value={s.sideBColor} onChange={(e) => setS({ ...s, sideBColor: e.target.value })}
                    className="opacity-0 w-full h-full cursor-pointer" />
                </label>
                <input value={s.sideBColor} onChange={(e) => setS({ ...s, sideBColor: e.target.value })}
                  className="flex-1 min-w-0 px-3 py-2 rounded-lg border outline-none focus:border-stone-400 bg-white text-sm font-mono"
                  style={{ borderColor: '#e1d4b3' }} />
              </div>
            </Field>
          </div>
          <div className="rounded-lg p-3 text-xs text-stone-600 flex gap-2" style={{ background: '#fbf7ee', border: '1px solid #e8dec9' }}>
            <Sparkles size={16} className="shrink-0 mt-0.5 text-stone-400" />
            <span>Pick a moderately dark accent so white text on buttons stays readable. Pastels work great for the side colors since they're just tinted dots and bars.</span>
          </div>
        </Section>

        <Section title="Sides">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Side A label">
              <input value={s.sideALabel} onChange={(e) => setS({ ...s, sideALabel: e.target.value })}
                placeholder="e.g. Sarah's family"
                className="w-full px-3 py-2 rounded-lg border outline-none focus:border-stone-400 bg-white"
                style={{ borderColor: '#e1d4b3' }} />
            </Field>
            <Field label="Side B label">
              <input value={s.sideBLabel} onChange={(e) => setS({ ...s, sideBLabel: e.target.value })}
                placeholder="e.g. James's family"
                className="w-full px-3 py-2 rounded-lg border outline-none focus:border-stone-400 bg-white"
                style={{ borderColor: '#e1d4b3' }} />
            </Field>
          </div>
        </Section>

        <Section title="Meal options">
          <div className="text-xs text-stone-500 mb-1">
            Customize the meal choices offered at your wedding. Renaming a meal will automatically update every guest who picked it.
          </div>
          <MealOptionsEditor
            options={s.mealOptions || []}
            onChange={(mealOptions) => setS({ ...s, mealOptions })}
          />
        </Section>

        <Section title="Headcount & budget">
          <div className="grid grid-cols-3 gap-3">
            <Field label="Guest goal">
              <input type="number" min="1" value={s.guestGoal}
                onChange={(e) => setS({ ...s, guestGoal: Math.max(1, parseInt(e.target.value) || 1) })}
                className="w-full px-3 py-2 rounded-lg border outline-none focus:border-stone-400 bg-white"
                style={{ borderColor: '#e1d4b3' }} />
            </Field>
            <Field label="Cost per guest ($)">
              <input type="number" min="0" value={s.costPerGuest}
                onChange={(e) => setS({ ...s, costPerGuest: Math.max(0, parseFloat(e.target.value) || 0) })}
                className="w-full px-3 py-2 rounded-lg border outline-none focus:border-stone-400 bg-white"
                style={{ borderColor: '#e1d4b3' }} />
            </Field>
            <Field label="Budget goal ($)">
              <input type="number" min="0" value={s.budgetGoal}
                onChange={(e) => setS({ ...s, budgetGoal: Math.max(0, parseFloat(e.target.value) || 0) })}
                className="w-full px-3 py-2 rounded-lg border outline-none focus:border-stone-400 bg-white"
                style={{ borderColor: '#e1d4b3' }} />
            </Field>
          </div>
          <Field label="Expected attendance rate for pending guests (%) — industry avg ~80%">
            <input type="number" min="0" max="100" value={s.expectedAttendanceRate}
              onChange={(e) => setS({ ...s, expectedAttendanceRate: Math.max(0, Math.min(100, parseInt(e.target.value) || 0)) })}
              className="w-full px-3 py-2 rounded-lg border outline-none focus:border-stone-400 bg-white"
              style={{ borderColor: '#e1d4b3' }} />
          </Field>
        </Section>
      </div>

      <div className="mt-6 flex justify-end gap-2 sticky bottom-0 bg-white pt-3 border-t" style={{ borderColor: '#f3ebd9' }}>
        <button onClick={onClose} className="px-4 py-2 rounded-lg text-stone-600 hover:bg-stone-100 transition text-sm">Cancel</button>
        <button onClick={() => { onSave(s); onClose(); }}
          className="px-5 py-2 rounded-lg text-sm transition hover:opacity-90 flex items-center gap-2"
          style={{ background: theme.accent, color: theme.accentText }}>
          <Save size={20} /> Save settings
        </button>
      </div>
    </ModalShell>
  );
}

function PhotoPicker({ photo, onChange }) {
  const theme = useTheme();
  const [busy, setBusy] = useState(false);
  const inputId = useRef(`photo-${Math.random().toString(36).slice(2, 10)}`).current;

  const handleFile = async (file) => {
    if (!file || !file.type.startsWith('image/')) return;
    setBusy(true);
    try {
      const dataUrl = await resizeImage(file);
      onChange(dataUrl);
    } catch {}
    finally { setBusy(false); }
  };

  if (photo) {
    return (
      <div className="flex items-center gap-3">
        <img src={photo} alt="" className="w-16 h-16 rounded-full object-cover border" style={{ borderColor: '#e8dec9' }} />
        <label htmlFor={inputId} className="text-sm px-3 py-1.5 rounded-full border transition hover:bg-stone-50 cursor-pointer flex items-center gap-1.5"
          style={{ borderColor: '#d6c8ad', color: theme.accent }}>
          <ImageIcon size={16} /> Replace
        </label>
        <button type="button" onClick={() => onChange(null)}
          className="text-sm px-3 py-1.5 rounded-full border transition hover:bg-red-50 flex items-center gap-1.5"
          style={{ borderColor: '#e8c8c5', color: '#b85450' }}>
          <X size={16} /> Remove
        </button>
        <input type="file" accept="image/*" id={inputId} className="hidden"
          onChange={(e) => { handleFile(e.target.files?.[0]); e.target.value = ''; }} />
      </div>
    );
  }

  return (
    <label htmlFor={inputId}
      className="flex items-center gap-2 px-3 py-2 rounded-lg border border-dashed cursor-pointer hover:bg-stone-50 transition text-sm text-stone-500"
      style={{ borderColor: '#d6c8ad' }}>
      <Camera size={18} />
      {busy ? 'Processing…' : 'Add a photo'}
      <input type="file" accept="image/*" id={inputId} className="hidden"
        onChange={(e) => { handleFile(e.target.files?.[0]); e.target.value = ''; }} />
    </label>
  );
}

function ModalShell({ children, title, onClose, maxWidth = 'lg' }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const widthClass = {
    sm: 'max-w-sm',
    md: 'max-w-md',
    lg: 'max-w-lg',
    xl: 'max-w-2xl',
    '2xl': 'max-w-3xl',
  }[maxWidth] || 'max-w-lg';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(40, 30, 20, 0.4)' }} onClick={onClose}>
      <div className={`bg-white rounded-2xl w-full ${widthClass} max-h-[90vh] overflow-y-auto shadow-xl border`}
        style={{ borderColor: '#e8dec9' }} onClick={(e) => e.stopPropagation()}>
        <div className="px-5 py-4 border-b flex items-center justify-between sticky top-0 bg-white z-10" style={{ borderColor: '#f3ebd9' }}>
          <h3 className="text-lg text-stone-800" style={{ fontFamily: 'Georgia, serif' }}>{title}</h3>
          <button onClick={onClose} className="p-1 text-stone-400 hover:text-stone-700 transition">
            <X size={22} />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

function Field({ label, children }) {
  return (
    <label className="block">
      <div className="text-xs uppercase tracking-wider text-stone-500 mb-1">{label}</div>
      {children}
    </label>
  );
}
