// Node 22 lacks RegExp.escape (used by site render.js). Load with: NODE_OPTIONS=--import=<this file>
if (!RegExp.escape) RegExp.escape = s => String(s).replace(/[\\^$.*+?()[\]{}|\/-]/g, "\\$&");
