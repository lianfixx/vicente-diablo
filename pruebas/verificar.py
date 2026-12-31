#!/usr/bin/env python3
"""Verificación local del repositorio Vicente Diablo. Sin red y sin dependencias.

Uso: python3 pruebas/verificar.py
Comprueba: (1) hashes del manifiesto de la copia recuperada, (2) enlaces, recursos y cabecera
de las páginas de sitio/, (3) traducciones completas, (4) que cada entrada del CHANGELOG tenga
«Agente:» y (5) que no haya patrones de secretos en archivos versionables.
Las pruebas de comportamiento en navegador están en pruebas/navegador.js.
"""
import hashlib, pathlib, re, sys

RAIZ = pathlib.Path(__file__).resolve().parent.parent
fallos = []


def hashes():
    total = 0
    for man in sorted(RAIZ.glob("recuperado/*/MANIFIESTO.sha256")):
        vistos = set()
        for linea in man.read_text(encoding="utf-8").splitlines():
            esperado, _, rel = linea.partition("  ")
            archivo = man.parent / rel
            vistos.add(rel)
            if not archivo.is_file():
                fallos.append(f"manifiesto: falta {archivo.relative_to(RAIZ)}")
            elif hashlib.sha256(archivo.read_bytes()).hexdigest() != esperado:
                fallos.append(f"manifiesto: hash distinto en {archivo.relative_to(RAIZ)}")
            total += 1
        for sub in ("sitio", "texto-renderizado"):
            for f in (man.parent / sub).rglob("*"):
                if f.is_file() and f.relative_to(man.parent).as_posix() not in vistos:
                    fallos.append(f"manifiesto: sin registrar {f.relative_to(RAIZ)}")
    return total


def enlaces():
    """Recursos y enlaces internos de sitio/: rutas absolutas resueltas contra sitio/."""
    sitio = RAIZ / "sitio"
    total = 0
    cabeceras = {}
    for pagina in sorted(sitio.rglob("*.html")):
        texto = pagina.read_text(encoding="utf-8")
        rel = pagina.relative_to(RAIZ)
        for ref in re.findall(r'(?:href|src)="([^"]+)"', texto):
            if re.match(r"(https?:|mailto:|tel:|#|data:|/api/)", ref):  # /api/ lo contestan las funciones
                continue
            total += 1
            ruta = ref.split("#")[0].split("?")[0]
            destino = sitio / ruta.lstrip("/") if ruta.startswith("/") else pagina.parent / ruta
            if not (destino.is_file() or (destino / "index.html").is_file()):
                fallos.append(f"{rel}: recurso o página inexistente ({ref})")
        for etiqueta in re.findall(r'<a [^>]*target="_blank"[^>]*>', texto):
            if "noopener" not in etiqueta:
                fallos.append(f"{rel}: target=_blank sin rel=noopener ({etiqueta[:70]})")
        if re.search(r'<script[^>]+src="https?://', texto) and "spotify-player" not in str(rel):
            fallos.append(f"{rel}: carga scripts de terceros")
        m = re.search(r'<header class="cabecera">.*?</header>', texto, re.S)
        if m and pagina.parent.name not in ("en", "nl", "fr"):  # ahí va traducida
            cabeceras.setdefault(m.group(0).replace('href="/#', 'href="#'), []).append(str(rel))
    if len(cabeceras) > 1:
        fallos.append("cabecera distinta entre páginas: " + " | ".join(v[0] for v in cabeceras.values()))
    for vieja in ("index.html", "contratar.html", "apoyar.html", "epk.html"):
        if (RAIZ / vieja).exists():
            fallos.append(f"{vieja}: la reconstrucción simplificada se retiró; no debe volver a la raíz")
    return total


def traducciones():
    """Cada clave de textos.js y textos-contrataciones.js existe y no está vacía en es, en, nl y fr,
    y cada data-t del HTML tiene su clave."""
    bloques = {}
    for archivo in ("textos.js", "textos-contrataciones.js"):
        fuente = (RAIZ / "sitio/assets/js" / archivo).read_text(encoding="utf-8")
        for lengua, bloque in re.findall(r"\n  (es|en|nl|fr): \{(.*?)\n  \},", fuente, re.S):
            bloques[lengua] = bloques.get(lengua, "") + bloque
    claves = {}
    for lengua in ("es", "en", "nl", "fr"):
        pares = re.findall(r'"([^"]+)":\s*"((?:[^"\\]|\\.)*)"', bloques.get(lengua, ""))
        claves[lengua] = {k: v for k, v in pares}
        if not pares:
            fallos.append(f"textos: falta el bloque «{lengua}»")
    base = set(claves["es"])
    for lengua in ("en", "nl", "fr"):
        for k in sorted(base - set(claves[lengua])):
            fallos.append(f"textos: falta «{k}» en {lengua}")
        for k, v in claves[lengua].items():
            if not v.strip():
                fallos.append(f"textos: «{k}» vacío en {lengua}")
    for pagina in (RAIZ / "sitio").rglob("*.html"):
        for k in re.findall(r'data-t(?:-aria|-alt|-ph)?="([^"]+)"', pagina.read_text(encoding="utf-8")):
            if k not in base:
                fallos.append(f"{pagina.relative_to(RAIZ)}: data-t sin texto «{k}»")
    return len(base)


def registro():
    entradas = re.split(r"^## ", (RAIZ / "CHANGELOG.md").read_text(encoding="utf-8"), flags=re.M)[1:]
    for e in entradas:
        if "- Agente:" not in e:
            fallos.append(f"CHANGELOG: entrada sin «Agente:» ({e.splitlines()[0]})")
    fechas = [e[:10] for e in entradas]
    if fechas != sorted(fechas, reverse=True):
        fallos.append("CHANGELOG: las entradas no están de la más reciente a la más antigua")
    return len(entradas)


def respaldo():
    """La copia mensual lleva todas las tablas menos el cuestionario, que se le promete borrar a Vicente."""
    tablas = {"d1_migrations"}
    for f in (RAIZ / "datos").glob("*.sql"):
        tablas |= set(re.findall(r"create table (?:if not exists )?(\w+)", f.read_text(encoding="utf-8"), re.I))
    orden = re.search(r"^npx wrangler d1 export .*$", (RAIZ / "README.md").read_text(encoding="utf-8"), re.M)
    lleva = set(re.findall(r"--table=(\w+)", orden.group(0))) if orden else set()
    if lleva != tablas - {"cuestionario"}:
        fallos.append(f"README, «Respaldo»: la copia debe llevar {sorted(tablas - {'cuestionario'})} y lleva {sorted(lleva)}")
    return len(lleva)


def secretos():
    patron = re.compile(
        r"(sk|rk|pk)_(live|test)_[A-Za-z0-9]{8,}|whsec_[A-Za-z0-9]{8,}|AKIA[0-9A-Z]{16}"
        r"|gh[pousr]_[A-Za-z0-9]{30,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|eyJ[A-Za-z0-9_-]{30,}\."
    )
    total = 0
    import subprocess
    versionables = set(subprocess.run(["git", "-C", str(RAIZ), "ls-files", "-co", "--exclude-standard"],
                                      capture_output=True, text=True).stdout.splitlines())
    for f in RAIZ.rglob("*"):
        if not f.is_file() or {".git", "__pycache__"} & set(f.relative_to(RAIZ).parts):
            continue
        if f.relative_to(RAIZ).as_posix() not in versionables:
            continue
        if f.suffix.lower() in {".webp", ".png", ".jpg", ".ico"}:
            continue
        total += 1
        if patron.search(f.read_text(encoding="utf-8", errors="ignore")):
            fallos.append(f"secretos: patrón sospechoso en {f.relative_to(RAIZ)}")
    return total


if __name__ == "__main__":
    print(f"manifiesto: {hashes()} archivos comprobados")
    print(f"enlaces del sitio: {enlaces()} comprobados")
    print(f"traducciones: {traducciones()} textos")
    print(f"registro: {registro()} entradas")
    print(f"respaldo: {respaldo()} tablas")
    print(f"secretos: {secretos()} archivos revisados")
    for f in fallos:
        print("FALLO ·", f)
    print("RESULTADO:", "falló" if fallos else "aprobado")
    sys.exit(1 if fallos else 0)
