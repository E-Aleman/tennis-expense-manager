"""Abre cada formulario generado en LibreOffice, recalcula TODO y compara con la app.

Uso (con LibreOffice y python3-uno instalados):
    python3 tests/libreoffice/recalc.py <carpeta>

Falla (código 1) si algún total recalculado difiere en más de 0.005 USD de lo que calculó
la app, o si quedan celdas con error (#N/A, #VALUE!…) en el encabezado, filas o totales.
"""

import json
import os
import subprocess
import sys
import time

import uno
from com.sun.star.beans import PropertyValue

TOL = 0.005
PORT = 2002


def prop(name, value):
    p = PropertyValue()
    p.Name = name
    p.Value = value
    return p


def connect():
    local = uno.getComponentContext()
    resolver = local.ServiceManager.createInstanceWithContext(
        "com.sun.star.bridge.UnoUrlResolver", local
    )
    url = f"uno:socket,host=127.0.0.1,port={PORT};urp;StarOffice.ComponentContext"
    for _ in range(90):
        try:
            return resolver.resolve(url)
        except Exception:  # noqa: BLE001 - LibreOffice todavía arrancando
            time.sleep(1)
    raise RuntimeError("No se pudo conectar con LibreOffice")


def main(folder):
    expected = json.load(open(os.path.join(folder, "expected.json"), encoding="utf-8"))
    proc = subprocess.Popen(
        [
            "soffice",
            "--headless",
            "--invisible",
            "--norestore",
            "--nologo",
            f"--accept=socket,host=127.0.0.1,port={PORT};urp;",
        ]
    )
    failures = []
    try:
        ctx = connect()
        desktop = ctx.ServiceManager.createInstanceWithContext("com.sun.star.frame.Desktop", ctx)
        for name, exp in sorted(expected.items()):
            url = uno.systemPathToFileUrl(os.path.abspath(os.path.join(folder, name)))
            doc = desktop.loadComponentFromURL(url, "_blank", 0, (prop("Hidden", True),))
            try:
                doc.calculateAll()
                sh = doc.Sheets.getByName("Expense Form")
                got = {}
                for ref in ("N86", "N97", "N100"):
                    c = sh.getCellRangeByName(ref)
                    if c.getError() != 0:
                        failures.append(f"{name} {ref}: error de fórmula ({c.getError()})")
                    got[ref] = c.getValue()
                for ref, val in exp.items():
                    if abs(got[ref] - val) > TOL:
                        failures.append(f"{name} {ref}: LibreOffice {got[ref]:.4f} ≠ app {val:.4f}")
                for ref in ["F4", "C5"] + [f"N{r}" for r in range(8, 86)] + [f"N{r}" for r in range(89, 97)]:
                    c = sh.getCellRangeByName(ref)
                    if c.getError() != 0:
                        failures.append(f"{name} {ref}: error de fórmula ({c.getError()})")
                print(f"{name}: N86={got['N86']:.2f} N97={got['N97']:.2f} N100={got['N100']:.2f}")
            finally:
                doc.close(True)
    finally:
        proc.terminate()
    if failures:
        print("\nDIFERENCIAS:\n" + "\n".join(failures))
        sys.exit(1)
    print(f"\nOK: {len(expected)} formularios recalculados en LibreOffice coinciden con la app.")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "lo-out")
