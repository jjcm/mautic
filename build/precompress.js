#!/usr/bin/env node

/**
 * Generate precompressed (.br and .gz) siblings for static text assets so the
 * web server can serve maximum-compression responses without compressing on
 * the fly. The .htaccess ships rewrite rules that pick these up when the
 * client advertises support via Accept-Encoding.
 *
 * Uses only Node's built-in zlib, so it adds no dependencies. Siblings are
 * regenerated only when the source file is newer, and are skipped entirely
 * when compression would not save space.
 */

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ROOT = path.resolve(__dirname, '..');

const ASSET_DIRS = [
    'assets/build',
    'media/css',
    'media/js',
    'media/libraries',
    'plugins/GrapesJsBuilderBundle/Assets/library/js/dist',
];

const COMPRESSIBLE = /\.(js|mjs|css|svg|json)$/;
const MIN_BYTES = 1024;

function* walk(dir) {
    for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            yield* walk(full);
        } else if (entry.isFile()) {
            yield full;
        }
    }
}

function upToDate(src, sibling) {
    try {
        return fs.statSync(sibling).mtimeMs >= fs.statSync(src).mtimeMs;
    } catch {
        return false;
    }
}

let written = 0;
let skipped = 0;

for (const dir of ASSET_DIRS) {
    const abs = path.join(ROOT, dir);
    if (!fs.existsSync(abs)) {
        continue;
    }

    for (const file of walk(abs)) {
        if (!COMPRESSIBLE.test(file) || fs.statSync(file).size < MIN_BYTES) {
            continue;
        }

        const brPath = `${file}.br`;
        const gzPath = `${file}.gz`;

        if (upToDate(file, brPath) && upToDate(file, gzPath)) {
            skipped++;
            continue;
        }

        const source = fs.readFileSync(file);

        const br = zlib.brotliCompressSync(source, {
            params: {
                [zlib.constants.BROTLI_PARAM_QUALITY]: zlib.constants.BROTLI_MAX_QUALITY,
                [zlib.constants.BROTLI_PARAM_SIZE_HINT]: source.length,
            },
        });
        const gz = zlib.gzipSync(source, {level: zlib.constants.Z_BEST_COMPRESSION});

        if (br.length < source.length) {
            fs.writeFileSync(brPath, br);
        }
        if (gz.length < source.length) {
            fs.writeFileSync(gzPath, gz);
        }
        written++;
    }
}

console.log(`precompress: ${written} asset(s) compressed, ${skipped} already up to date.`);
