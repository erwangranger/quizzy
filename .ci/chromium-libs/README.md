# Chromium shared-library closure for the smoke job

The CI job image links Chromium against eight shared libraries it does not
ship (`libatk`, `libatk-bridge`, `libatspi`, `libcups`, `libxkbcommon`,
`libXcomposite`, `libXdamage`, `libXrandr`, plus the `libavahi` pair that
`libcups` pulls in), and the job runs without root, so
`npx playwright install --with-deps` cannot install them (run 333 died at
`su: Authentication failure`). These eleven unmodified shared libraries are
the complete `ldd` closure for both the Chromium and headless-shell binaries
Playwright 1.66 installs.

Provenance: extracted from CentOS Stream 9 (el9) RPMs fetched from
mirror.stream.centos.org (packages atk, at-spi2-atk, at-spi2-core, cups-libs,
libXcomposite, libXdamage, libxkbcommon, libXrandr, libXi, avahi-libs), then
pruned to the minimal closure the browser binaries need. Licenses travel with
the source packages (LGPLv2+ for the accessibility stack and avahi, GPLv2 for
cups-libs, MIT/X11 for the X extensions and libxkbcommon); the files are
redistributed unmodified.

Refresh: rebuild a staging dir by running `ldd` on the freshly installed
browser binaries with only this dir on `LD_LIBRARY_PATH`, adding files until
the output is clean for both `chromium-*/chrome` and
`chromium_headless_shell-*/chrome-headless-shell`, then replace the files
here. The e2e smoke (green run) is the acceptance test.
