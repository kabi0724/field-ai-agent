// Справочники и генерация демо-данных для прототипа "Полевой AI-агент"

const JOB_TYPES = [
  { id: 'no_internet', label: 'Нет интернета' },
  { id: 'low_speed', label: 'Низкая скорость' },
  { id: 'fiber_break', label: 'Обрыв оптики / подозрение на обрыв' },
  { id: 'onu_not_activating', label: 'ONU не активируется (комиссионинг)' },
  { id: 'other', label: 'Другое' },
];

const VENDORS = [
  { id: 'nokia', label: 'Nokia', apiIntegrated: true },
  { id: 'calix', label: 'Calix', apiIntegrated: false },
  { id: 'other', label: 'Другой / неизвестно', apiIntegrated: false },
];

const CLOSURE_CATEGORIES = [
  { id: 'patchcord', label: 'Замена патч-корда' },
  { id: 'reactivation', label: 'Переактивация порта' },
  { id: 'cleaning', label: 'Чистка коннектора' },
  { id: 'other', label: 'Другое' },
];

const SPECIALIST_STATUSES = ['Новичок', 'Профессионал', 'Мастер', 'Эксперт'];

const SIGNAL_OPTIONS = [
  'Норма (лучше −25 dBm)',
  'Низкий (−25…−28 dBm)',
  'Критично (ниже −28 dBm)',
  'Нет сигнала / не считывается',
];

const LOS_OPTIONS = ['Не горит (норма)', 'Горит постоянно', 'Мигает'];

const ONU_STATUS_OPTIONS = [
  'Online / Working',
  'Offline',
  'Not provisioned / LOS on OLT',
  'Не проверялось (нет доступа к OLT)',
];

const FIBER_OPTIONS = ['ОК, чистый', 'Загрязнён', 'Повреждён / залом', 'Не проверялось'];

function jobLabel(id) { return (JOB_TYPES.find(j => j.id === id) || {}).label || id; }
function vendorLabel(id) { return (VENDORS.find(v => v.id === id) || {}).label || id; }
function vendorMeta(id) { return VENDORS.find(v => v.id === id) || VENDORS[2]; }
function closureLabel(id) { return (CLOSURE_CATEGORIES.find(c => c.id === id) || {}).label || id; }

function uid(prefix) {
  return prefix + '_' + Math.random().toString(36).slice(2, 9);
}

function daysAgo(n, hours) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  if (hours) d.setHours(d.getHours() - hours);
  return d.toISOString();
}

function seedState() {
  const installers = [
    { id: 'inst1', name: 'Игорь Петров', status: 'Профессионал' },
    { id: 'inst2', name: 'Данияр Ахметов', status: 'Новичок' },
    { id: 'inst3', name: 'Сергей Ким', status: 'Мастер' },
  ];

  const cases = [
    {
      id: 'c1',
      installerId: 'inst3',
      addressPortId: 'ул. Абая 12, порт 1/1/3',
      jobType: 'no_internet',
      vendor: 'nokia',
      equipmentModel: 'Nokia G-140W-C',
      checklist: {
        signal: 'Критично (ниже −28 dBm)',
        los: 'Горит постоянно',
        onuStatus: 'Offline',
        fiberIntegrity: 'Загрязнён',
        photoName: 'connector_photo.jpg',
        geo: { lat: 43.238, lng: 76.889 },
      },
      autoFetched: true,
      status: 'validated',
      closure: { category: 'cleaning', comment: '', result: 'helped' },
      escalation: null,
      engineerResolution: null,
      validation: { verdict: 'like', comment: '', validatedBy: 'Инженер (демо)', validatedAt: daysAgo(9) },
      repeatFlag: false,
      isNewPattern: false,
      createdAt: daysAgo(10),
      updatedAt: daysAgo(9),
    },
    {
      id: 'c2',
      installerId: 'inst1',
      addressPortId: 'мкр. Алмагуль 5, порт 2/2/8',
      jobType: 'low_speed',
      vendor: 'nokia',
      equipmentModel: 'Nokia G-140W-C',
      checklist: {
        signal: 'Низкий (−25…−28 dBm)',
        los: 'Не горит (норма)',
        onuStatus: 'Online / Working',
        fiberIntegrity: 'ОК, чистый',
        photoName: null,
        geo: { lat: 43.222, lng: 76.851 },
      },
      autoFetched: true,
      status: 'validated',
      closure: { category: 'patchcord', comment: '', result: 'helped' },
      escalation: null,
      engineerResolution: null,
      validation: { verdict: 'like', comment: '', validatedBy: 'Инженер (демо)', validatedAt: daysAgo(6) },
      repeatFlag: false,
      isNewPattern: false,
      createdAt: daysAgo(7),
      updatedAt: daysAgo(6),
    },
    {
      id: 'c3',
      installerId: 'inst2',
      addressPortId: 'ул. Момышулы 44, порт 1/3/1',
      jobType: 'fiber_break',
      vendor: 'calix',
      equipmentModel: 'Calix 716GE',
      checklist: {
        signal: 'Нет сигнала / не считывается',
        los: 'Горит постоянно',
        onuStatus: 'Not provisioned / LOS on OLT',
        fiberIntegrity: 'Повреждён / залом',
        photoName: 'fiber_damage.jpg',
        geo: { lat: 43.201, lng: 76.933 },
      },
      autoFetched: false,
      status: 'disputed',
      closure: { category: 'patchcord', comment: '', result: 'helped' },
      escalation: null,
      engineerResolution: null,
      validation: {
        verdict: 'dislike',
        comment: 'Судя по фото, залом ближе к сплиттеру — похоже на временное решение, нужно перепроверить через 2 недели.',
        validatedBy: 'Инженер (демо)',
        validatedAt: daysAgo(2),
      },
      repeatFlag: false,
      isNewPattern: true,
      createdAt: daysAgo(3),
      updatedAt: daysAgo(2),
    },
    {
      id: 'c4',
      installerId: 'inst2',
      addressPortId: 'пр. Райымбека 100, порт 4/1/6',
      jobType: 'onu_not_activating',
      vendor: 'other',
      equipmentModel: 'ZTE F660 (неизвестная прошивка)',
      checklist: {
        signal: 'Норма (лучше −25 dBm)',
        los: 'Не горит (норма)',
        onuStatus: 'Не проверялось (нет доступа к OLT)',
        fiberIntegrity: 'ОК, чистый',
        photoName: null,
        geo: { lat: 43.25, lng: 76.91 },
      },
      autoFetched: false,
      status: 'escalated',
      closure: null,
      escalation: {
        reason: 'Низкая уверенность / новый паттерн — нет доступа к OLT для вендора вне пилота',
        note: 'Сигнал в норме, оптика чистая, но ONU не комиссионится. Проверил патч-корд — не помогло.',
      },
      engineerResolution: null,
      validation: null,
      repeatFlag: false,
      isNewPattern: true,
      createdAt: daysAgo(0, 3),
      updatedAt: daysAgo(0, 3),
    },
    {
      id: 'c5',
      installerId: 'inst1',
      addressPortId: 'ул. Абая 12, порт 1/1/3',
      jobType: 'no_internet',
      vendor: 'nokia',
      equipmentModel: 'Nokia G-140W-C',
      checklist: {
        signal: 'Низкий (−25…−28 dBm)',
        los: 'Мигает',
        onuStatus: 'Offline',
        fiberIntegrity: 'Загрязнён',
        photoName: 'connector_photo2.jpg',
        geo: { lat: 43.238, lng: 76.889 },
      },
      autoFetched: true,
      status: 'closed_pending_validation',
      closure: { category: 'cleaning', comment: '', result: 'helped' },
      escalation: null,
      engineerResolution: null,
      validation: null,
      repeatFlag: true,
      isNewPattern: false,
      createdAt: daysAgo(0, 20),
      updatedAt: daysAgo(0, 19),
    },
  ];

  return { installers, currentInstallerId: 'inst1', currentRole: 'installer', cases };
}
