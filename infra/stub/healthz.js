// Placeholder service until the real one lands. Answers 200 on every path. Port from $PORT.
require('node:http').createServer((_, r) => r.end('{"status":"ok","stub":true}')).listen(+process.env.PORT || 8000);
