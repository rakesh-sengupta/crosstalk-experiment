// Unit test of the calibration fit: extracts fitLogistic from experiment.js and checks it on synthetic data.
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.resolve(__dirname, '../experiment/experiment.js'), 'utf8');
const fnSrc = src.slice(src.indexOf('function fitLogistic'), src.indexOf('function computeCalibration'));
const fitLogistic = new Function(fnSrc + '; return fitLogistic;')();
const tilts = [4, 8, 12, 16, 24];
function chosen(hits, n = 10) {
  const k = hits.map((h) => Math.round(h * n));
  const f = fitLogistic(tilts.map(Math.log), k, tilts.map(() => n));
  if (!f || f.b <= 0) return 'fit failed';
  return Math.exp((Math.log(0.8 / 0.2) - f.a) / f.b).toFixed(2) + ' deg';
}
console.log('typical observer  [.2 .5 .7 .9 1.0] ->', chosen([0.2, 0.5, 0.7, 0.9, 1.0]));
console.log('easier observer   [.5 .8 .9 1 1]    ->', chosen([0.5, 0.8, 0.9, 1.0, 1.0]));
console.log('harder observer   [.1 .2 .4 .6 .8]  ->', chosen([0.1, 0.2, 0.4, 0.6, 0.8]));
console.log('non-monotonic     [.3 .6 .5 .9 .8]  ->', chosen([0.3, 0.6, 0.5, 0.9, 0.8]));
console.log('perfect steps      [0 0 1 1 1]       ->', chosen([0, 0, 1, 1, 1]));
console.log('flat               [.5 .5 .5 .5 .5]  ->', chosen([0.5, 0.5, 0.5, 0.5, 0.5]));
