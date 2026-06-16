// Petit logger horodate, sans dependance, avec niveaux et couleurs ANSI.
// Les logs sont clairs pour suivre la surveillance dans la console.

const COLORS = {
  reset: '\x1b[0m',
  gray: '\x1b[90m',
  blue: '\x1b[34m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  red: '\x1b[31m',
  cyan: '\x1b[36m',
};

function ts() {
  return new Date().toLocaleString('fr-FR', { hour12: false });
}

function line(color, tag, args) {
  const prefix = `${COLORS.gray}[${ts()}]${COLORS.reset} ${color}${tag}${COLORS.reset}`;
  // eslint-disable-next-line no-console
  console.log(prefix, ...args);
}

export const logger = {
  info: (...a) => line(COLORS.blue, 'INFO ', a),
  ok: (...a) => line(COLORS.green, 'OK   ', a),
  warn: (...a) => line(COLORS.yellow, 'WARN ', a),
  error: (...a) => line(COLORS.red, 'ERROR', a),
  watch: (...a) => line(COLORS.cyan, 'WATCH', a),
  alert: (...a) => line(COLORS.green, 'ALERT', a),
};
