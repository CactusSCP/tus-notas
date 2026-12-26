// ==========================================================
// db.js — Base de datos SQLite (sql.js) guardada en IndexedDB
// 100% compatible con GitHub Pages (sin servidor, sin COOP/COEP)
// ==========================================================

const IDB_NAME = 'tus-notas-sqlite-db';
const IDB_STORE = 'archivos';
const IDB_KEY = 'notas.sqlite';
const SQLJS_CDN = 'https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.12.0';

let SQL = null;
let db = null;

// --- Helpers de IndexedDB para persistir el archivo .sqlite ---
function openIDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const idb = req.result;
      if (!idb.objectStoreNames.contains(IDB_STORE)) {
        idb.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function readDbBytes() {
  const idb = await openIDB();
  return new Promise((resolve, reject) => {
    const tx = idb.transaction(IDB_STORE, 'readonly');
    const store = tx.objectStore(IDB_STORE);
    const req = store.get(IDB_KEY);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

async function writeDbBytes(uint8Array) {
  const idb = await openIDB();
  return new Promise((resolve, reject) => {
    const tx = idb.transaction(IDB_STORE, 'readwrite');
    const store = tx.objectStore(IDB_STORE);
    const req = store.put(uint8Array, IDB_KEY);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

async function saveDB() {
  if (!db) return;
  const bytes = db.export();
  await writeDbBytes(bytes);
}

// --- Helper para consultas SELECT que devuelven array de objetos ---
function queryAll(sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const rows = [];
  while (stmt.step()) {
    rows.push(stmt.getAsObject());
  }
  stmt.free();
  return rows;
}

function queryOne(sql, params = []) {
  const rows = queryAll(sql, params);
  return rows.length ? rows[0] : null;
}

async function execute(sql, params = []) {
  db.run(sql, params);
  await saveDB();
}

// --- Esquema SQL relacional ---
function createSchema() {
  db.run(`
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS configuracion (
      clave TEXT PRIMARY KEY,
      valor TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS semestres (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      numero INTEGER NOT NULL UNIQUE,
      nombre TEXT NOT NULL,
      es_actual INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS asignaturas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      semestre_id INTEGER NOT NULL,
      nombre TEXT NOT NULL,
      simbolo TEXT NOT NULL DEFAULT '%',
      creditos INTEGER NOT NULL DEFAULT 3,
      nota_manual REAL DEFAULT NULL,
      creada_en TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (semestre_id) REFERENCES semestres(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS evaluaciones (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      asignatura_id INTEGER NOT NULL,
      nombre TEXT NOT NULL,
      porcentaje REAL NOT NULL,
      nota REAL NOT NULL,
      FOREIGN KEY (asignatura_id) REFERENCES asignaturas(id) ON DELETE CASCADE
    );
  `);
}

function seedIfEmpty() {
  // Configuración base mínima — NO se insertan materias falsas si no completó onboarding
  const defaults = [
    ['onboarding_completado', '0'],
    ['avatar_inicial', 'W'],
    ['nombre_usuario', ''],
    ['nombre_carrera', ''],
    ['creditos_carrera', '200'],
    ['nota_maxima', '20'],
    ['nota_aprobatoria', '10'],
  ];
  for (const [k, v] of defaults) {
    db.run(
      'INSERT OR IGNORE INTO configuracion (clave, valor) VALUES (?, ?)',
      [k, v]
    );
  }
}

async function completarOnboarding({
  nombre,
  avatar,
  carrera,
  creditosCarrera,
  notaMaxima,
  notaAprobatoria,
  totalSemestres,
  semestreActual,
  incluirSemestre0 = false,
}) {
  db.run('DELETE FROM semestres');
  const total = Math.max(1, Math.min(30, Number(totalSemestres) || 1));
  const minSem = incluirSemestre0 ? 0 : 1;
  const parsedActual = parseInt(semestreActual, 10);
  const rawActual = Number.isNaN(parsedActual) ? minSem : parsedActual;
  const actual = Math.max(minSem, Math.min(total, rawActual));

  for (let i = minSem; i <= total; i++) {
    db.run(
      'INSERT INTO semestres (numero, nombre, es_actual) VALUES (?, ?, ?)',
      [i, `Semestre ${i}`, i === actual ? 1 : 0]
    );
  }

  const pairs = [
    ['nombre_usuario', (nombre || 'Estudiante').trim()],
    ['avatar_inicial', (avatar || (nombre || 'E')[0]).trim().slice(0, 2).toUpperCase()],
    ['nombre_carrera', (carrera || '').trim()],
    ['creditos_carrera', String(Math.max(1, Number(creditosCarrera) || 200))],
    ['nota_maxima', String(Math.max(1, Number(notaMaxima) || 20))],
    ['nota_aprobatoria', String(Math.max(0, Number(notaAprobatoria) || 10))],
    ['onboarding_completado', '1'],
  ];

  for (const [k, v] of pairs) {
    db.run(
      'INSERT INTO configuracion (clave, valor) VALUES (?, ?) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor',
      [k, v]
    );
  }

  await saveDB();
}

function loadSampleData() {
  const sem4 = queryOne('SELECT id FROM semestres WHERE es_actual = 1') || queryOne('SELECT id FROM semestres ORDER BY numero ASC LIMIT 1');
  if (!sem4) return;
  const maxG = Number(getConfigMap().nota_maxima) || 20;
  const scale = maxG / 20;

  const sampleSubjects = [
    { nombre: 'Cálculo II', simbolo: '∑', creditos: 4, nota: Number((18.2 * scale).toFixed(1)) },
    { nombre: 'Programación II', simbolo: '{}', creditos: 4, nota: Number((16.5 * scale).toFixed(1)) },
    { nombre: 'Física II', simbolo: 'φ', creditos: 3, nota: Number((14.0 * scale).toFixed(1)) },
    { nombre: 'Bases de Datos', simbolo: 'DB', creditos: 4, nota: Number((19.0 * scale).toFixed(1)) },
  ];
  for (const s of sampleSubjects) {
    db.run(
      'INSERT INTO asignaturas (semestre_id, nombre, simbolo, creditos, nota_manual) VALUES (?, ?, ?, ?, ?)',
      [sem4.id, s.nombre, s.simbolo, s.creditos, s.nota]
    );
  }

  const calc = queryOne('SELECT id FROM asignaturas WHERE nombre = ? ORDER BY id DESC LIMIT 1', ['Cálculo II']);
  if (calc) {
    db.run('INSERT INTO evaluaciones (asignatura_id, nombre, porcentaje, nota) VALUES (?, ?, ?, ?)', [calc.id, 'Parcial 1', 35, Number((18 * scale).toFixed(1))]);
    db.run('INSERT INTO evaluaciones (asignatura_id, nombre, porcentaje, nota) VALUES (?, ?, ?, ?)', [calc.id, 'Parcial 2', 35, Number((19 * scale).toFixed(1))]);
    db.run('INSERT INTO evaluaciones (asignatura_id, nombre, porcentaje, nota) VALUES (?, ?, ?, ?)', [calc.id, 'Talleres / Quizzes', 30, Number((17.5 * scale).toFixed(1))]);
    db.run('UPDATE asignaturas SET nota_manual = NULL WHERE id = ?', [calc.id]);
  }
}

async function seedSampleData() {
  loadSampleData();
  await saveDB();
}

// --- Inicialización principal ---
async function initDatabase() {
  if (typeof initSqlJs !== 'function') {
    throw new Error('No se pudo cargar sql.js desde el CDN. Verifica tu conexión la primera vez.');
  }

  // Pedir almacenamiento persistente al navegador (reduce riesgo de borrado automático)
  if (navigator.storage && navigator.storage.persist) {
    navigator.storage.persist().catch(() => {});
  }

  SQL = await initSqlJs({
    locateFile: (file) => `${SQLJS_CDN}/${file}`,
  });

  const savedBytes = await readDbBytes();
  if (savedBytes && savedBytes.byteLength > 0) {
    db = new SQL.Database(new Uint8Array(savedBytes));
    createSchema();
    db.run('PRAGMA foreign_keys = ON;');
  } else {
    db = new SQL.Database();
    createSchema();
    seedIfEmpty();
    await saveDB();
  }

  return db;
}

// --- API de Configuración ---
function getConfigMap() {
  const rows = queryAll('SELECT clave, valor FROM configuracion');
  const map = {};
  for (const r of rows) map[r.clave] = r.valor;
  return map;
}

async function setConfig(clave, valor) {
  await execute(
    'INSERT INTO configuracion (clave, valor) VALUES (?, ?) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor',
    [clave, String(valor)]
  );
}

// --- API de Semestres ---
function getSemestres() {
  return queryAll('SELECT * FROM semestres ORDER BY numero ASC');
}

async function addSemestre(numero, nombre, marcarActual = false) {
  if (marcarActual) {
    db.run('UPDATE semestres SET es_actual = 0');
  }
  await execute(
    'INSERT INTO semestres (numero, nombre, es_actual) VALUES (?, ?, ?)',
    [Number(numero), nombre || `Semestre ${numero}`, marcarActual ? 1 : 0]
  );
  return queryOne('SELECT * FROM semestres WHERE numero = ?', [Number(numero)]);
}

async function setSemestreActual(semestreId) {
  db.run('UPDATE semestres SET es_actual = 0');
  await execute('UPDATE semestres SET es_actual = 1 WHERE id = ?', [Number(semestreId)]);
}

async function deleteSemestre(semestreId) {
  await execute('DELETE FROM semestres WHERE id = ?', [Number(semestreId)]);
}

// --- API de Asignaturas (con cálculo automático desde evaluaciones) ---
function getAsignaturasConNotas(semestreId = null) {
  const where = semestreId ? 'WHERE a.semestre_id = ?' : '';
  const params = semestreId ? [Number(semestreId)] : [];

  const rows = queryAll(`
    SELECT
      a.id,
      a.semestre_id,
      s.numero AS semestre_numero,
      a.nombre,
      a.simbolo,
      a.creditos,
      a.nota_manual,
      COUNT(e.id) AS num_evaluaciones,
      COALESCE(SUM(e.porcentaje), 0) AS porcentaje_evaluado,
      COALESCE(SUM(e.nota * e.porcentaje / 100.0), 0) AS nota_ponderada
    FROM asignaturas a
    JOIN semestres s ON s.id = a.semestre_id
    LEFT JOIN evaluaciones e ON e.asignatura_id = a.id
    ${where}
    GROUP BY a.id
    ORDER BY s.numero DESC, a.id DESC
  `, params);

  return rows.map((r) => {
    const tieneEval = r.num_evaluaciones > 0;
    const pctEval = Number(Number(r.porcentaje_evaluado).toFixed(2));
    let notaFinal = 0;
    if (tieneEval) {
      notaFinal = Number(r.nota_ponderada);
    } else if (r.nota_manual !== null && r.nota_manual !== undefined) {
      notaFinal = Number(r.nota_manual);
    }
    return {
      ...r,
      porcentaje_evaluado: pctEval,
      tiene_evaluaciones: tieneEval,
      nota_final: Number(notaFinal.toFixed(2)),
    };
  });
}

async function addAsignatura({ semestre_id, nombre, simbolo, creditos, nota_manual }) {
  await execute(
    'INSERT INTO asignaturas (semestre_id, nombre, simbolo, creditos, nota_manual) VALUES (?, ?, ?, ?, ?)',
    [
      Number(semestre_id),
      nombre.trim(),
      (simbolo || '%').trim().slice(0, 2) || '%',
      Math.max(0, Number(creditos) || 0),
      nota_manual === '' || nota_manual === null || nota_manual === undefined
        ? null
        : Number(nota_manual),
    ]
  );
  return queryOne('SELECT * FROM asignaturas ORDER BY id DESC LIMIT 1');
}

async function updateAsignatura(id, { semestre_id, nombre, simbolo, creditos, nota_manual }) {
  await execute(
    `UPDATE asignaturas
     SET semestre_id = ?, nombre = ?, simbolo = ?, creditos = ?, nota_manual = ?
     WHERE id = ?`,
    [
      Number(semestre_id),
      nombre.trim(),
      (simbolo || '%').trim().slice(0, 2) || '%',
      Math.max(0, Number(creditos) || 0),
      nota_manual === '' || nota_manual === null || nota_manual === undefined
        ? null
        : Number(nota_manual),
      Number(id),
    ]
  );
}

async function deleteAsignatura(id) {
  await execute('DELETE FROM asignaturas WHERE id = ?', [Number(id)]);
}

// --- API de Evaluaciones ---
function getEvaluaciones(asignaturaId) {
  return queryAll(
    'SELECT * FROM evaluaciones WHERE asignatura_id = ? ORDER BY id ASC',
    [Number(asignaturaId)]
  );
}

async function addEvaluacion({ asignatura_id, nombre, porcentaje, nota }) {
  await execute(
    'INSERT INTO evaluaciones (asignatura_id, nombre, porcentaje, nota) VALUES (?, ?, ?, ?)',
    [Number(asignatura_id), nombre.trim(), Number(porcentaje), Number(nota)]
  );
}

async function deleteEvaluacion(evalId) {
  await execute('DELETE FROM evaluaciones WHERE id = ?', [Number(evalId)]);
}

// --- Exportar / Importar archivo .sqlite real ---
function exportSqliteBytes() {
  return db.export();
}

async function importSqliteFile(file) {
  const buffer = await file.arrayBuffer();
  const nextDb = new SQL.Database(new Uint8Array(buffer));
  try {
    nextDb.exec("SELECT name FROM sqlite_master WHERE type='table'");
  } catch (err) {
    nextDb.close();
    throw err;
  }
  db.close();
  db = nextDb;
  createSchema();
  db.run('PRAGMA foreign_keys = ON;');
  // Asegurar que la BD importada entre directo a la app sin repetir onboarding
  db.run(
    "INSERT INTO configuracion (clave, valor) VALUES ('onboarding_completado', '1') ON CONFLICT(clave) DO UPDATE SET valor = '1'"
  );
  await saveDB();
}

async function resetAllData(withSample = false) {
  db.close();
  db = new SQL.Database();
  createSchema();
  if (withSample) {
    for (let i = 1; i <= 8; i++) {
      db.run('INSERT INTO semestres (numero, nombre, es_actual) VALUES (?, ?, ?)', [i, `Semestre ${i}`, i === 4 ? 1 : 0]);
    }
    const defaults = [
      ['onboarding_completado', '1'],
      ['avatar_inicial', 'W'],
      ['nombre_usuario', 'Estudiante'],
      ['nombre_carrera', ''],
      ['creditos_carrera', '200'],
      ['nota_maxima', '20'],
      ['nota_aprobatoria', '10'],
    ];
    for (const [k, v] of defaults) {
      db.run('INSERT INTO configuracion (clave, valor) VALUES (?, ?)', [k, v]);
    }
    loadSampleData();
  } else {
    seedIfEmpty();
  }
  await saveDB();
}

// --- Ejecutar SQL libre (Consola SQL) ---
async function runCustomSQL(sqlText) {
  const trimmed = sqlText.trim();
  if (!trimmed) return [];
  const results = db.exec(trimmed);
  // Quitar comentarios SQL (-- y /* */) antes de detectar si fue sentencia de escritura
  const stripped = trimmed
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/--.*$/gm, '')
    .trim();
  if (/^(insert|update|delete|create|drop|alter|replace|pragma|vacuum)\b/i.test(stripped)) {
    await saveDB();
  }
  return results;
}

window.NotasDB = {
  initDatabase,
  getConfigMap,
  setConfig,
  completarOnboarding,
  seedSampleData,
  getSemestres,
  addSemestre,
  setSemestreActual,
  deleteSemestre,
  getAsignaturasConNotas,
  addAsignatura,
  updateAsignatura,
  deleteAsignatura,
  getEvaluaciones,
  addEvaluacion,
  deleteEvaluacion,
  exportSqliteBytes,
  importSqliteFile,
  resetAllData,
  runCustomSQL,
};
