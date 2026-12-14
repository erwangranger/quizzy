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

## Integrity manifest (SHA256SUMS)

`SHA256SUMS` lists the SHA-256 digest of each of the eleven vendored files.
The smoke job runs `sha256sum -c --strict SHA256SUMS` from this directory
before `LD_LIBRARY_PATH` is set, so the job fails on any byte change, missing
file, or unreadable file. It does not detect extra unlisted files in this
directory; the manifest is the authority for what is loaded.

Source NVRA (CentOS Stream 9, each file byte-identical to the RPM payload,
checked by the t_55cc896d provenance review; RPM GPG signatures were not
checked):

| File | RPM NVRA |
| --- | --- |
| libXcomposite.so.1 | libXcomposite-0.4.5-7.el9 |
| libXdamage.so.1 | libXdamage-1.1.5-7.el9 |
| libXi.so.6 | libXi-1.7.10-11.el9 |
| libXrandr.so.2 | libXrandr-1.5.2-8.el9 |
| libatk-1.0.so.0 | atk-2.36.0-5.el9 |
| libatk-bridge-2.0.so.0 | at-spi2-atk-2.38.0-4.el9 |
| libatspi.so.0 | at-spi2-core-2.40.3-1.el9 |
| libavahi-client.so.3 | avahi-libs-0.8-24.el9 |
| libavahi-common.so.3 | avahi-libs-0.8-24.el9 |
| libcups.so.2 | cups-libs-2.3.3op2-39.el9 |
| libxkbcommon.so.0 | libxkbcommon-1.0.3-4.el9 |

To change a binary, rebuild the staging dir per "Refresh" above, then
regenerate the manifest from the new files and update the NVRA table in the
same commit: `ls *.so* | sort > /tmp/libs && sha256sum $(cat /tmp/libs) > SHA256SUMS`.
Do not regenerate the manifest to match binaries you have not traced to an
RPM; that defeats the check.
