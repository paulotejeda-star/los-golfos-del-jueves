#!/usr/bin/env python3
"""Caddy PTC · Garmin Golf → caddy-data.json

Baja de Garmin Connect el handicap, las tarjetas y el golpe por golpe de Paulo,
calcula la estrategia y escribe ../caddy-data.json (solo agregados: ni tokens
ni coordenadas GPS salen al archivo publicado).

Uso (con el venv de VityHealth, que ya trae garth):
  "<VityHealth>/garmin-venv/bin/python" -I caddy/caddy_sync.py

Tokens: GARMIN_TOKENS (default: tokens de VityHealth). Solo se leen; el refresh
de oauth2 vive en memoria y no se escribe de vuelta.
"""
import json
import math
import os
import statistics as st
import sys
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

import garth
import requests

# garth baja sus llaves de S3 sin límite de tiempo y el 19-nov se quedó colgado ahí:
# toda llamada lleva 30 s de tope para que falle con error en vez de esperar para siempre.
_request = requests.Session.request
requests.Session.request = lambda self, *a, **k: _request(self, *a, **{"timeout": 30, **k})

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / "caddy-data.json"
DEFAULT_TOKENS = Path(
    "/Users/paulotejeda/Documents/Visual Studio Code Claude/01-Lead-Connect/VityHealth/garmin_tokens"
)
BASE = "https://connectapi.garmin.com/gcs-golfcommunity/api/v2"
UA = "GCM-iOS-5.7.2.1"
SEMI = 180 / 2**31  # semicírculos de Garmin → grados
INSIDE = 30  # metros: frontera del juego corto
# El plan hoyo por hoyo con golpe por golpe es de La Huerta; las rondas en otros
# campos se listan en el progreso pero no mezclan su tarjeta con la de La Huerta.
HOME = "huerta"
# Rondas que no fueron el juego de Paulo: se ven en el progreso, marcadas, pero no
# entran a los promedios ni a las distancias del Caddy. (El handicap lo calcula
# Garmin y ahí ya quedó contada.) Clave: (fecha, n-ésima ronda de ese día).
EXCLUDE = {}
# Rondas que se quitan del todo: no salen en el progreso ni en ningún cálculo del
# Caddy. El handicap sigue como lo da Garmin. Clave: (fecha, n-ésima ronda de ese día).
# 16-nov, 2ª: la jugó otra persona con el reloj de Paulo; él pidió quitarla (25-nov).
DROP = {("2026-11-16", 2)}
# Vueltas en que Paulo siguió el plan del Caddy al pie de la letra (dictado de Paulo).
# Clave: (fecha, n-ésima ronda del día) → nota. 12-dic, 2ª vuelta: 43 golpes contra 53 de la 1ª.
FOLLOWED_PLAN = {("2026-12-12", 2): "seguiste el plan al pie de la letra"}
# Palos que dictó Paulo el 22-nov-2026, porque el reloj no los marcó. En estas rondas
# salió con su Driver (M4) en los par 4 y par 5. Clave: (fecha, n-ésima ronda del día).
# 1-dic, las dos vueltas: salió con el Driver (lo dictó el mismo día).
# 2-dic, las dos vueltas: Driver de salida y las 4 le salieron bien (dictado del mismo día;
# lo peor de ese día fueron los approach). La 2ª vuelta arrancó en el hoyo 7.
# 5-dic, las dos vueltas: Driver de salida (dictado el 7-dic). En la 1ª, una salida muy buena
# (hoyo 6: 153 m al fairway); en la 2ª, la del hoyo 6 pegó en un árbol y de ahí avanzó con la
# Madera 3 (ver MISHIT_TEE y CLUB_NOTES). El reloj no vio la salida del hoyo 1 en ninguna.
# 3-dic (51 y 43), 8-dic (46) y 9-dic (100 en 18 hoyos): Paulo no dictó palos; entran a la
# tarjeta y al progreso, sin palo.
# 10-dic, las dos vueltas (44 y 43, con el grupo del jueves): M4 de salida en el 1 y el 6, las
# cuatro muy bien pegadas (dictado del mismo día). El reloj solo midió la del 6 en la 1ª vuelta.
# 26-dic (tarjeta de 18 = dos vueltas): Driver en el 1 y el 6 de las dos (dictado del mismo día).
# 27-dic (90 = 48 + 42): Driver en el 1 y el 6 de las dos (dictado del mismo día). Salió mal,
# menos la del 6 de la 1ª vuelta (178 m). La del 1 de esa vuelta no la registró el reloj.
DRIVER_ROUNDS = {("2026-11-18", 1), ("2026-11-22", 1), ("2026-11-22", 2),
                 ("2026-12-01", 1), ("2026-12-01", 2),
                 ("2026-12-02", 1), ("2026-12-02", 2),
                 ("2026-12-05", 1), ("2026-12-05", 2),
                 ("2026-12-10", 1), ("2026-12-10", 2),
                 ("2026-12-26", 1), ("2026-12-27", 1)}
# Tarjeta del grupo cuando el reloj perdió hoyos: (fecha, ronda del día) → (hoyos, golpes).
# 10-dic, 2ª vuelta: el reloj se reinició, guardó 8 hoyos (37 golpes) sin golpe por golpe y
# perdió el 9. La tarjeta del grupo dice 43 (87 = 44 + 43), con 4 en el último hoyo. Decisión de
# Paulo (10-dic): mandan los 37 del reloj más el 4 del hoyo 9 de la tarjeta = 41.
CARD = {("2026-12-10", 2): (9, 41)}
# Golpes que el reloj guardó en otro hoyo: (fecha, ronda del día, hoyo del reloj, golpe) →
# hoyo del reloj donde se pegaron. 10-dic, 1ª vuelta: a las 11:28 y 11:29, antes de la salida
# del 2 (11:36), guardó dos golpes en el hoyo 3; el primero sale a 86 m de la bandera del 1 y
# cae a 3 m, el segundo sale de ahí. Son del hoyo 1, donde no guardó nada.
WRONG_HOLE = {("2026-12-10", 1, 3, 1): 1, ("2026-12-10", 1, 3, 2): 1}
# La Huerta es de 9 hoyos. Si Paulo arranca a media vuelta, el reloj sigue la numeración
# como si fuera la segunda mitad de 18: el 1-dic salió del 7 y grabó 7, 8, 9 y luego el 1
# como hoyo 10, el 2 como 11… hasta el 6 como 15. Se confirmó con la bandera: la del «10»
# cae a 0 m de la del hoyo 1 en las demás rondas. En La Huerta el hoyo n > 9 es el n − 9.
HOME_HOLES = 9
# Salidas mal pegadas (dictado de Paulo): el golpe cuenta en la tarjeta, pero no entra a la
# distancia del palo. Clave: (fecha, ronda del día, hoyo real). 1-dic: de las 4 salidas con
# Driver solo la del hoyo 6 de la 2ª vuelta (177 m) salió bien; 52, 67 y 72 m fueron malas.
# 5-dic, 2ª vuelta, hoyo 6: la bola pegó en un árbol y regresó (34 m). No mide al Driver.
MISHIT_TEE = {("2026-12-01", 1, 1), ("2026-12-01", 1, 6), ("2026-12-01", 2, 1),
              ("2026-12-05", 2, 6),
              # 26-dic: 3 de las 4 salidas mal pegadas (91, 91 y 93 m); la buena, r10, 185 m.
              ("2026-12-26", 1, "r1"), ("2026-12-26", 1, "r6"), ("2026-12-26", 1, "r15"),
              # 27-dic: 89 m (hoyo 1, 2ª vuelta) y 48 m (hoyo 6, 2ª vuelta), las dos al rough.
              ("2026-12-27", 1, "r10"), ("2026-12-27", 1, "r15")}
# Salidas en que el reloj y el dictado no cuadran: no entran a la distancia del palo ni a la
# lista de salidas con Driver hasta que Paulo diga. La del 27-dic, hoyo 6 de la 1ª vuelta (178 m
# al fairway), la confirmó él el mismo día: fue buena y cuenta.
TEE_PENDING = set()
# Salidas que el reloj no midió: grabó un solo golpe, de la salida a la bandera, y la tarjeta
# trae más golpes. Ese «golpe» mide lo que mide el hoyo, no la salida: no entra a la distancia
# del palo ni a las distancias del hoyo (los golpes de la tarjeta sí cuentan).
# Clave: (fecha, ronda del día, hoyo real). 2-dic, 1ª vuelta, hoyo 1: 213 m de salida a
# bandera con 5 golpes en la tarjeta. 9-dic (ronda de 18 en La Huerta), hoyo 1 de la 1ª vuelta
# (el reloj lo grabó como 10): 210 m de salida a bandera con 7 en la tarjeta.
# En par 3 el mismo patrón (un golpe de la salida a la bandera y 4 o más en la tarjeta) sigue
# contando como salida al green: está sin revisar (p. ej. 10-dic, 1ª vuelta, hoyo 7).
#
# «rNN» = número de hoyo que grabó el reloj. Se usa cuando la misma tarjeta trae el hoyo dos
# veces (en La Huerta, r1 y r10 son el hoyo 1) y la nota es solo de una de las dos.
# 20-dic, r10 (hoyo 1): 238 m de salida a bandera con 5 en la tarjeta.
# Par 3 del 16, 20 y 23-dic: un solo golpe que acaba a 0 m de la bandera y 4 o 5 en la tarjeta.
# Paulo dictó el 25-dic que en ninguna salida de par 3 está llegando bien al green, así que ese
# «green» es el reloj cerrando el hoyo. (Los casos de par 3 anteriores al 16-dic siguen igual.)
# 26-dic (84 = 44 + 40): lo mismo en el 4 de la 1ª vuelta (73 m, 4 golpes) y
# en el 7 de la 2ª (r16, 106 m, 4 golpes).
UNMEASURED_TEE = {("2026-12-02", 1, 1), ("2026-12-09", 1, 1),
                  ("2026-12-16", 1, "r4"), ("2026-12-16", 1, "r13"),
                  ("2026-12-20", 1, "r10"), ("2026-12-20", 1, "r11"),
                  ("2026-12-20", 1, "r12"), ("2026-12-20", 1, "r14"),
                  ("2026-12-23", 1, "r13"),
                  ("2026-12-26", 1, "r4"), ("2026-12-26", 1, "r16"),
                  # 27-dic: lo mismo en el 7 de la 1ª vuelta (101 m, 4 golpes).
                  ("2026-12-27", 1, "r7")}
# Golpes que el reloj guardó en el hoyo antes de jugarlo y que no son del hoyo:
# (fecha, ronda del día, hoyo real) → número del primer golpe que sí cuenta.
# 15-dic, hoyo 7: 3 golpes en la tarjeta y 7 en el reloj. Los 6 primeros (12:38 a 13:06)
# salen del rough, a entre 157 y 185 m de la bandera, en un hoyo que mide 99; la salida es
# el 7 (98 m, queda a 7 m). Sin esto la «salida» sería un golpe de 32 m.
# 20-dic: la tarjeta es de 18 pero hubo más hoyos. Golpes sueltos en el 4 y el 5 (10:34 y 10:36),
# luego 6 a 9 (10:49 a 11:26), una vuelta entera (r10 a r18, 11:48 a 13:12) y otra vez del 1 al 7
# (13:28 a 14:38). El reloj juntó los golpes de las dos pasadas en r4 a r7: cuenta la última.
FIRST_SHOT = {("2026-12-15", 1, 7): 7,
              ("2026-12-20", 1, "r4"): 2, ("2026-12-20", 1, "r5"): 2,
              ("2026-12-20", 1, "r6"): 5, ("2026-12-20", 1, "r7"): 3}
# Hoyos en que no se sabe a cuál de las dos pasadas corresponde la tarjeta: la salida sí mide,
# pero no entran al juego corto. 20-dic, r7: 7 en la tarjeta; por los golpes parecen 4 de la
# primera pasada más 3 de la segunda. El total de la ronda (85) se queda como lo da Garmin.
CARD_DOUBT = {("2026-12-20", 1, "r7")}
# Rondas en que la salida de par 4 y 5 NO fue con el Driver: (fecha, ronda del día) → palo.
# SECOND_CLUB: el palo del golpe que sigue a esa salida (el siguiente que registró el reloj).
# 26-nov, las dos vueltas: salió con el Híbrido 4 y pegó el 2º golpe con la Madera 3
# (lo dictó Paulo el mismo día). En la 1ª vuelta el reloj no registró la salida del hoyo 6:
# ese hoyo queda sin palo.
TEE_CLUB = {("2026-11-26", 1): "Híbrido 4", ("2026-11-26", 2): "Híbrido 4"}
SECOND_CLUB = {("2026-11-26", 1): "Madera 3", ("2026-11-26", 2): "Madera 3"}
# Golpes puntuales: (fecha, ronda del día, hoyo, número de golpe en Garmin) → (palo, metros).
# Los metros son los que dijo Paulo y mandan sobre el reloj, que en estos midió mal
# (47, 25 y 175 m): Driver de 100 yd y 165 yd, Madera 3 de «100 o 120 m» (punto medio).
# Con metros en None, Paulo dictó solo el palo y se queda la medida del reloj.
# 5-dic, 1ª vuelta, hoyo 6: la salida con Driver (153 m al fairway). El reloj la grabó con
# lie de salida «Rough» (esa mesa de salida cae fuera del tee en el mapa de Garmin; arranca
# a 206 m de la bandera, como las demás salidas del 6), y sin esta nota no se le atribuye.
# 5-dic, 2ª vuelta, hoyo 6: 2º golpe con la Madera 3 después del árbol (111 m, al fairway).
YD = 0.9144
CLUB_NOTES = {
    ("2026-11-22", 1, 6, 1): ("Driver", round(100 * YD)),
    ("2026-11-22", 1, 6, 2): ("Madera 3", 110),
    ("2026-11-22", 2, 6, 1): ("Driver", round(165 * YD)),
    ("2026-12-05", 1, 6, 1): ("Driver", None),
    ("2026-12-05", 2, 6, 2): ("Madera 3", None),
    # 23-dic, último hoyo (el 6 de la 2ª pasada, dictado el 25-dic): salida con la Madera 3 desde
    # las marcas azules (197 m al fairway) y AW de 93 m a la orilla del green. Ver HIGHLIGHTS.
    ("2026-12-23", 1, "r15", 1): ("Madera 3", None),
    ("2026-12-23", 1, "r15", 2): ("AW", None),
}
# Rondas con palos dictados. Si no están en DRIVER_ROUNDS ni en TEE_CLUB solo cuentan los golpes
# anotados: no se supone Driver en las demás salidas ni se quitan golpes por la pausa de 20 min
# (el 23-dic, hoyo 9, pasaron 20:42 entre la salida que se quedó abajo y el siguiente golpe).
NOTED_ROUNDS = {k[:2] for k in CLUB_NOTES}
# Lo mejor de una salida, dictado por Paulo: sale en Mi plan y en la salida de ese hoyo en En vivo.
# `m` en None = el reloj no lo registró y Paulo no dio la distancia.
HIGHLIGHTS = [{
    "date": "2026-12-23", "hole": 6, "par": 4, "strokes": 4, "tee": "azules",
    "steps": [
        {"club": "Madera 3", "m": 197, "text": "tiro perfecto, con el green a la vista"},
        {"club": "AW", "m": 93, "text": "cruzaste y quedó en la orilla del green"},
        {"club": "Sand 56°", "m": None, "text": "approach y la dejaste dada"},
    ],
}]
# Lo que Paulo quiere corregir en la salida de los par 3 (dictado el 25-dic).
TEE3_NOTE = {"date": "2026-12-25", "text": "no la estoy levantando"}
# Tiros de práctica que dicta Paulo. No entran a la distancia del palo, que sale solo de golpes en
# el campo; se ven en «Tus últimas salidas» y en el plan de juego. `warm` = los primeros, malos;
# `next` = los que siguieron y `good` = cuántos de esos salieron derechos, de `yd` yardas.
# 27-dic, después de la ronda: dictó 15 tiros (4 + 10 suman 14: falta uno sin detalle). No dijo el
# palo; por el contexto (hablaba del Driver) y la distancia va como Driver.
PRACTICE = [{"date": "2026-12-27", "club": "Driver", "shots": 15, "warm": 4, "next": 10, "good": 9,
             "yd": [165, 190]}]
# Vueltas de 9 dentro de una tarjeta más larga que no cuentan hasta que Paulo las confirme.
# El 38 de los primeros 9 hoyos del 6-oct (tarjeta de 12) lo confirmó Paulo el 26-dic: es su
# mejor vuelta.
NINES_PENDING = set()
# Salida «abajo»: avanza menos de la mitad del hoyo. Se mide en las últimas RECENT_CARDS tarjetas.
RECENT_CARDS = 3
LOW_TEE = 0.5
# Cómo lo dijo Paulo, para mostrarlo mientras el palo tenga un solo golpe anotado.
CLUB_RANGE = {"Madera 3": "de 100 a 120 m"}
# Golpes que el reloj no registró y Paulo dictó con su distancia: palo → [(metros, campo)].
# Hoyo 1 de La Huerta, 22-nov: salida con el M4 de 170 yd (1ª vuelta) y 140 yd (2ª vuelta).
CLUB_UNRECORDED = {"Driver": [(round(170 * YD), "La Huerta"), (round(140 * YD), "La Huerta")]}
# Arena: el reloj no la registra (ningún golpe sale con lie «Bunker»), así que va lo que dicta
# Paulo: (fecha, hoyo, palo, golpes que tardó en salir). El Caddy aconseja el palo con el que
# sale en menos golpes. 5-dic en La Huerta (dictado el 7-dic, sin decir en cuál de las dos
# vueltas): hoyo 2 con el 56°, 3 golpes para salir; hoyo 5 con el 60° nuevo, 1 golpe.
# El 60° (lob wedge) no está en la guía de distancias de Paulo: no entra a la tabla de la
# bolsa (BAG) hasta que él dé su distancia; la app lo muestra aparte, como palo de arena.
SAND = [("2026-12-05", 2, "Sand 56°", 3), ("2026-12-05", 5, "Lob 60°", 1)]
# Un columpio de práctica queda guardado en un hoyo mucho antes de jugarlo (el 22-nov,
# dos en el hoyo 7 con hora anterior a la salida del 1). Más de 20 min antes del
# siguiente golpe del mismo hoyo = no fue parte del hoyo.
MAX_GAP_MS = 20 * 60 * 1000


def session():
    garth.resume(os.environ.get("GARMIN_TOKENS", str(DEFAULT_TOKENS)))
    c = garth.client
    c.refresh_oauth2()
    headers = {"Authorization": str(c.oauth2_token), "User-Agent": UA}

    def get(path, **params):
        r = c.sess.get(BASE + path, params=params or None, headers=headers, timeout=30)
        if not r.ok:
            raise SystemExit(f"Garmin {r.status_code} en {path}: {r.text[:300]}")
        return r.json()

    return get


def meters(a, b):
    la1, lo1, la2, lo2 = (v * SEMI * math.pi / 180 for v in (a["lat"], a["lon"], b["lat"], b["lon"]))
    return 6371000 * math.hypot((lo2 - lo1) * math.cos((la1 + la2) / 2), la2 - la1)


def mean(xs, nd=1):
    xs = list(xs)
    return round(st.mean(xs), nd) if xs else None


def noted_hole(table, day, round_no, n, raw, *rest):
    """Llave de la nota de un hoyo en `table`, por hoyo real o por el número del reloj («rNN»)."""
    return next((k for k in ((day, round_no, n, *rest), (day, round_no, f"r{raw}", *rest)) if k in table), None)


def drop_stale(sh):
    """Quita los golpes guardados mucho antes de jugar el hoyo (ver MAX_GAP_MS)."""
    keep = sh[-1:]
    for x in reversed(sh[:-1]):
        if x.get("shotTime") and keep[0].get("shotTime") and keep[0]["shotTime"] - x["shotTime"] > MAX_GAP_MS:
            break
        keep.insert(0, x)
    return keep


def driver_shot(sh):
    """La salida real del hoyo, o None si el reloj no deja claro cuál fue.

    Un golpe que arranca en lie Unknown es un columpio camino a la salida: cuenta el
    siguiente. Uno que va de salida a salida es ambiguo y no se le atribuye al Driver.
    """
    first = sh[0]
    if first["startLoc"].get("lie") == "Unknown" and len(sh) > 1:
        first = sh[1]
    if first["startLoc"].get("lie") != "TeeBox" or first["endLoc"].get("lie") == "TeeBox":
        return None
    return first


def main():
    get = session()
    stats = get("/player/stats")
    summaries = get("/scorecard/summary", **{"per-page": 200, "user-locale": "es"})["scorecardSummaries"]

    club_list = get("/club/player", **{"per-page": 100})
    club_types = {t["value"]: t["name"] for t in get("/club/types")}
    rounds, holes = [], []
    full_shots, club_shots = [], defaultdict(list)
    dictated = defaultdict(list)  # palo → golpes que Paulo dictó (no entran a la tabla del plan)
    drives = []  # salidas con el Driver que midió el reloj en La Huerta, buenas y malas
    course = None
    summaries = sorted(summaries, key=lambda s: s.get("startTime") or "")
    per_day = defaultdict(int)
    for s in summaries:
        det = get("/scorecard/detail", **{"scorecard-ids": str(s["id"]), "include-longest-shot-distance": "true"})
        d = det["scorecardDetails"][0]
        sc = d["scorecard"]
        snap = det["courseSnapshots"][0]
        pars = snap["holePars"]
        day = (sc.get("formattedStartTime") or sc["startTime"])[:10]
        per_day[day] += 1
        if (day, per_day[day]) in DROP:
            continue
        skip = EXCLUDE.get((day, per_day[day]))
        home = HOME in (snap.get("name") or "").lower()
        if course is None and home:
            tee = next((t for t in snap.get("tees", []) if t.get("name") == sc.get("teeBox")), (snap.get("tees") or [{}])[0])
            course = {
                "name": snap["name"],
                "city": snap.get("city"),
                "par18": snap.get("roundPar"),
                "rating18": tee.get("rating"),
                "slope": tee.get("slope"),
                "holeIndex": [int(tee["holeHandicaps"][i:i + 2]) for i in range(0, 36, 2)] if tee.get("holeHandicaps") else None,
                "pars": [int(p) for p in pars],
            }
        played = [h for h in sc["holes"] if h.get("strokes")]
        real = (lambda num: (num - 1) % HOME_HOLES + 1) if home else (lambda num: num)
        par_played = sum(int(pars[real(h["number"]) - 1]) for h in played)
        n_holes, total = len(played), sc.get("strokes")
        card = CARD.get((day, per_day[day]))
        if card:  # el reloj perdió hoyos: manda la tarjeta del grupo (ver CARD)
            n_holes, total = card
            par_played = sum(int(p) for p in pars[:n_holes])
        # Vueltas completas de 9 dentro de una tarjeta más larga (La Huerta): cuentan para el promedio
        by_num = {h["number"]: h["strokes"] for h in played}
        nines = [sum(by_num[i] for i in block) for block in (range(1, 10), range(10, 19))
                 if home and n_holes > 9 and (day, per_day[day]) not in NINES_PENDING and all(i in by_num for i in block)]
        rounds.append({
            "date": sc.get("formattedStartTime", sc["startTime"])[:10],
            "holes": n_holes,
            "strokes": total,
            "par": par_played,
            "overPerHole": round((total - par_played) / n_holes, 2) if n_holes else None,
            "longest": round(d.get("longestShotInMeters") or 0),
            **({} if home else {"course": snap.get("name"), "tee": sc.get("teeBox"),
                                 "perHole": [h.get("strokes") for h in sorted(sc["holes"], key=lambda h: h["number"])]}),
            **({"nines": nines} if nines else {}),
            **({"excluded": skip} if skip else {}),
            **({"followedPlan": FOLLOWED_PLAN[(day, per_day[day])]} if (day, per_day[day]) in FOLLOWED_PLAN else {}),
        })
        round_no = per_day[day]
        driver_round = (day, round_no) in DRIVER_ROUNDS or (day, round_no) in TEE_CLUB
        if skip or not (home or driver_round):
            continue

        shots = get(f"/shot/scorecard/{s['id']}/hole",
                    **{"hole-numbers": "-".join(str(i) for i in range(1, 19)), "image-size": "IMG_730X730"})
        strokes = {h["number"]: h.get("strokes") for h in sc["holes"]}
        fairway = {h["number"]: h.get("fairwayShotOutcome") for h in sc["holes"]}
        where = "La Huerta" if home else (snap.get("name") or "").split(" Residencial")[0].replace("Tiburon", "Tiburón")
        by_raw = {hs["holeNumber"]: hs for hs in shots.get("holeShots", [])}
        for hs in list(by_raw.values()):  # golpes guardados en otro hoyo (ver WRONG_HOLE)
            for x in list(hs.get("shots") or []):
                to = WRONG_HOLE.get((day, round_no, hs["holeNumber"], x["shotOrder"]))
                if to in by_raw:
                    hs["shots"].remove(x)
                    by_raw[to]["shots"] = (by_raw[to].get("shots") or []) + [x]
        for hs in shots.get("holeShots", []):
            raw = hs["holeNumber"]  # número que grabó el reloj (llave de strokes y fairway)
            n = real(raw)  # hoyo real del campo
            pin = hs.get("pinPosition")
            sh = sorted(hs.get("shots") or [], key=lambda x: x["shotOrder"])
            first_ok = FIRST_SHOT.get(noted_hole(FIRST_SHOT, day, round_no, n, raw), 0)
            sh = [x for x in sh if x["shotOrder"] >= first_ok]
            # Solo en las rondas revisadas: el 4-nov un mismo hoyo se jugó dos veces con
            # más de 20 min de diferencia y este filtro borraría golpes reales.
            if driver_round:
                sh = drop_stale(sh)
            if not pin or not sh or not strokes.get(raw):
                continue
            unmeasured = noted_hole(UNMEASURED_TEE, day, round_no, n, raw) is not None
            if (driver_round or (day, round_no) in NOTED_ROUNDS) and not unmeasured:
                noted = {}
                for x in sh:
                    note = CLUB_NOTES.get(noted_hole(CLUB_NOTES, day, round_no, n, raw, x["shotOrder"]))
                    if note:
                        noted[x["shotOrder"]] = note[0]
                        if note[1] is not None:
                            x["meters"] = note[1]
                tee_shot = driver_shot(sh) if driver_round and int(pars[n - 1]) >= 4 else None
                pending = noted_hole(TEE_PENDING, day, round_no, n, raw) is not None
                mishit = noted_hole(MISHIT_TEE, day, round_no, n, raw) is not None
                if home and tee_shot and not pending and (day, round_no) in DRIVER_ROUNDS:
                    drives.append({"date": day, "hole": n, "m": round(tee_shot["meters"]), "bad": mishit})
                if tee_shot and not noted and not mishit and not pending:
                    noted[tee_shot["shotOrder"]] = TEE_CLUB.get((day, round_no), "Driver")
                    nxt = next((x for x in sh if x["shotOrder"] > tee_shot["shotOrder"]), None)
                    second = SECOND_CLUB.get((day, round_no))
                    if second and nxt and nxt.get("shotType") not in ("PUTT", "CHIP"):
                        noted[nxt["shotOrder"]] = second
                for x in sh:
                    if x["shotOrder"] in noted:
                        dictated[noted[x["shotOrder"]]].append((x["meters"], where))
            if not home:
                continue
            for x in ([] if unmeasured else sh):
                if x.get("shotType") in ("TEE", "APPROACH", "LAYUP") and x.get("meters", 0) > 40:
                    full_shots.append(x["meters"])
                    if x.get("clubId"):
                        club_shots[x["clubId"]].append(x["meters"])
            dist = [meters(x["startLoc"], pin) for x in sh]
            long_shots = sum(1 for v in dist if v > INSIDE)
            holes.append({
                "n": n,
                "par": int(pars[n - 1]),
                "strokes": strokes[raw],
                "len": dist[0],
                "tee": sh[0]["meters"],
                "left": meters(sh[0]["endLoc"], pin),
                "teeLie": sh[0]["endLoc"].get("lie"),
                "inside": strokes[raw] - long_shots,
                "fairway": fairway.get(raw),
                "unmeasured": unmeasured,
                "doubt": noted_hole(CARD_DOUBT, day, round_no, n, raw) is not None,
                "card": (day, round_no),
            })

    # Handicap de cancha (fórmula WHS) y par personal por hoyo
    hi = stats.get("handicap")
    ch18 = round(hi * course["slope"] / 113 + (course["rating18"] - course["par18"])) if hi and course.get("slope") else None
    personal = []
    for i in range(9):
        idx = course["holeIndex"][i] if course.get("holeIndex") else 18
        extra = (ch18 // 18) + (1 if idx <= ch18 % 18 else 0) if ch18 else 0
        personal.append(course["pars"][i] + extra)

    by_hole = defaultdict(list)
    for h in holes:
        by_hole[h["n"]].append(h)
    # Si el reloj marcó la salida tarde (p. ej. un hoyo de 74 m medido en 8 m), esa
    # ronda no sirve para distancias: se descarta la que mide menos del 70% de la
    # mediana del hoyo. Los golpes sí cuentan. Igual si el reloj no midió la salida
    # (UNMEASURED_TEE).
    for H in by_hole.values():
        med = st.median(h["len"] for h in H)
        for h in H:
            h["ok"] = not h["unmeasured"] and h["len"] >= 0.7 * med

    def group(par):
        H = [h for h in holes if h["par"] == par]
        V = [h for h in H if h["ok"]]
        return {
            "n": len(H),
            "nTee": len(V),
            "avgStrokes": mean((h["strokes"] for h in H), 2),
            "holeLen": mean((h["len"] for h in V), 0),
            "teeDist": mean((h["tee"] for h in V), 0),
            "leftToPin": mean((h["left"] for h in V), 0),
            "teeOnGreen": sum(1 for h in V if h["teeLie"] == "Green"),
            "teeRough": sum(1 for h in V if h["teeLie"] == "Rough"),
            "teeBunker": sum(1 for h in V if h["teeLie"] == "Bunker"),
            # Solo hoyos con la salida registrada: si el reloj no la marcó, los golpes
            # que faltan se contarían como juego corto (22-nov, hoyo 1: 1.4 → 3.3).
            "insideAvg": mean((h["inside"] for h in V if not h["doubt"]), 2),
        }

    p3, p4 = group(3), group(4)
    blowups = sum(1 for h in holes if h["strokes"] >= h["par"] + 4)

    # Ahorros que estima el Caddy por cada 9 hoyos (7 par 3 y 2 par 4 en La Huerta)
    n3 = sum(1 for p in course["pars"][:9] if p == 3)
    n4 = sum(1 for p in course["pars"][:9] if p == 4)
    save_short = round(max(0, (p3["insideAvg"] or 0) - 3.0) * n3, 1)
    save_tee3 = round(min(1.5, max(0, ((p3["teeRough"] + p3["teeBunker"]) / max(p3["n"], 1)) * n3 * 0.25)), 1)
    save_p4 = round(max(0, (p4["avgStrokes"] or 0) - 5.5) * n4, 1)
    save_damage = round(blowups / max(len(holes), 1) * 9 * 1.5, 1)

    mine = [r for r in rounds if not r.get("excluded") and not r.get("course")]
    nine = [r["strokes"] for r in mine if r["holes"] == 9] + [v for r in mine for v in r.get("nines", [])]
    avg9 = mean(nine, 0) if nine else round((p3["avgStrokes"] * n3 + p4["avgStrokes"] * n4))

    plan = []
    for i in range(9):
        n = i + 1
        H = by_hole.get(n, [])
        plan.append({
            "n": n,
            "par": course["pars"][i],
            "index": course["holeIndex"][i] if course.get("holeIndex") else None,
            "personalPar": personal[i],
            "len": round(st.median([h["len"] for h in H if h["ok"]])) if H else None,
            "avg": mean((h["strokes"] for h in H), 1),
            "best": min((h["strokes"] for h in H), default=None),
            "times": len(H),
            "tee": mean((h["tee"] for h in H if h["ok"]), 0),
            "inside": mean((h["inside"] for h in H if h["ok"] and not h["doubt"]), 1),
        })

    # Salida de los par 3 en las últimas tarjetas: cuántas se quedaron abajo y en qué hoyos
    cards = sorted({h["card"] for h in holes})[-RECENT_CARDS:]
    recent3 = [h for h in holes if h["par"] == 3 and h["ok"] and h["card"] in cards]
    low = lambda h: h["tee"] < LOW_TEE * h["len"]
    clean = [h for h in recent3 if not low(h)]
    tee3 = {
        "dates": [d for d, _ in cards],
        "n": len(recent3),
        "low": sum(1 for h in recent3 if low(h)),
        "green": sum(1 for h in recent3 if h["teeLie"] == "Green"),
        "cleanLeft": mean((h["left"] for h in clean), 0),
        "byHole": [{"n": i + 1, "len": plan[i]["len"], "times": sum(1 for h in recent3 if h["n"] == i + 1),
                    "low": [round(h["tee"]) for h in recent3 if h["n"] == i + 1 and low(h)]}
                   for i in range(9) if course["pars"][i] == 3],
        "note": TEE3_NOTE,
    }

    # Bolsa: distancia de cada palo. Si el reloj trae el palo marcado (3 tiros o más)
    # se usa la mediana real; si no, se estima: el palo más largo = el 10% más largo
    # de tus tiros completos; los demás siguen la escalera de la tabla (ver LADDER).
    # Bolsa real de Paulo (25-nov-2026, confirmada el 10-dic): los híbridos 4 y 5 entraron
    # en lugar de los hierros 4 y 5, y el 52° es de aproximación. El putter (Spider) no va
    # aquí: la app lo muestra aparte. El chipper salió el 10-dic (el rodado es con el PW) y
    # el 60° es solo de arena (va en SAND, no en la tabla). En Garmin varios palos están retirados, así que la lista manda;
    # el segundo valor liga el palo con su tipo en Garmin para usar la distancia real
    # cuando el reloj traiga el palo marcado (si Garmin nombra distinto los híbridos,
    # ajusta ese valor).
    BAG = [("Driver", "Driver"), ("Madera 3", "3 Wood"),
           ("Híbrido 4", "4 Hybrid"), ("Híbrido 5", "5 Hybrid"), ("Hierro 6", "6 Iron"), ("Hierro 7", "7 Iron"),
           ("Hierro 8", "8 Iron"), ("Hierro 9", "9 Iron"), ("PW", "Pitching Wedge"), ("AW", "Gap Wedge"),
           ("Wedge 52°", None), ("Sand 56°", "Sand Wedge")]
    MODELS = {"Driver": "M4", "Madera 3": "R11", "Híbrido 4": "Qi4D", "Híbrido 5": "Qi35D"}
    garmin_ids = {club_types.get(c["clubTypeId"]): c["id"] for c in club_list if not c.get("deleted")}
    fs = sorted(full_shots)
    # Guía de distancias que mandó Paulo el 22-nov (columna de hombres, en yardas), tal
    # cual. Su SW es el 56°. No trae AW ni 52°: se reparten parejo entre el PW y el 56°.
    # Los híbridos toman la fila del hierro que reemplazan hasta tener 3 golpes marcados.
    LADDER_YD = {"Driver": 230, "Madera 3": 215, "Híbrido 4": 170, "Híbrido 5": 160, "Hierro 6": 150,
                 "Hierro 7": 140, "Hierro 8": 130, "Hierro 9": 115, "PW": 105, "AW": 97,
                 "Wedge 52°": 89, "Sand 56°": 80}
    est = {name: v * YD for name, v in LADDER_YD.items()}
    for name, extra in CLUB_UNRECORDED.items():
        dictated[name].extend(extra)
    clubs = []
    for name, gtype in BAG:
        real = club_shots.get(garmin_ids.get(gtype), []) if gtype else []
        clubs.append({
            "name": name,
            "m": round(st.median(real)) if len(real) >= 3 else round(est[name]),
            "source": "garmin" if len(real) >= 3 else "estimado",
            **({"model": MODELS[name]} if name in MODELS else {}),
            # Lo real de los golpes dictados va aparte: `m` sigue siendo la tabla, porque
            # el plan ordena la bolsa por distancia y un Driver de 153 m quedaría abajo
            # del Hierro 4 y se sugeriría para tirar a green.
            **({"dictated": {
                "n": len(dictated[name]),
                **({"range": CLUB_RANGE[name]} if len(dictated[name]) == 1 and name in CLUB_RANGE else {}),
                "median": round(st.median(v for v, _ in dictated[name])),
                "best": round(max(v for v, _ in dictated[name])),
                "byCourse": {w: sum(1 for _, c in dictated[name] if c == w)
                             for w in sorted({c for _, c in dictated[name]})},
            }} if dictated.get(name) else {}),
        })
    # Arena: por palo, cuántas veces cayó y cuántos golpes tardó en salir. Gana el de menos
    # golpes por caída; en empate, el que tiene más caídas anotadas.
    sand_by = defaultdict(list)
    for _, _, club, n_out in SAND:
        sand_by[club].append(n_out)
    sand_clubs = sorted(({"club": c, "times": len(v), "strokes": sum(v), "avg": round(sum(v) / len(v), 1)}
                         for c, v in sand_by.items()), key=lambda x: (x["avg"], -x["times"]))
    sand = {"events": [{"date": d, "hole": h, "club": c, "strokes": n_out} for d, h, c, n_out in SAND],
            "byClub": sand_clubs, "best": sand_clubs[0]["club"]} if SAND else None
    shots_pct = {k: round(fs[int(q * (len(fs) - 1))]) for k, q in (("p50", .5), ("p75", .75), ("p90", .9))} if fs else {}

    sg = []
    names = {"DRIVE": "Salida", "APPROACH": "Aproximación", "CHIP": "Chip", "PUTT": "Putt",
             "BUNKER": "Bunker", "RECOVERY": "Recuperación"}
    for r in stats.get("strokesGainedRatings", []):
        sg.append({
            "key": r["statShotType"],
            "name": names.get(r["statShotType"], r["statShotType"]),
            "you": r.get("playerStrokesGained"),
            "group": r.get("groupStrokesGained"),
            "trend": r.get("trend"),
        })

    data = {
        "player": "Paulo Tejeda C",
        "updated": datetime.now(timezone.utc).isoformat(timespec="minutes"),
        "handicap": hi,
        "courseHandicap18": ch18,
        "rounds": rounds,
        "numRounds": stats.get("numRounds"),
        "holesWithShots": len(holes),
        "course": {k: course[k] for k in ("name", "city", "par18", "rating18", "slope", "pars", "holeIndex")},
        "personalPar9": sum(personal),
        "par9": sum(course["pars"][:9]),
        "avg9": avg9,
        "fairway": stats.get("roundStat", {}),
        "strokesGained": sg,
        "par3": p3,
        "par4": p4,
        "tee3": tee3,
        "highlights": HIGHLIGHTS,
        "drives": [x for x in drives if x["date"] in {d for d, _ in cards}],
        "practice": PRACTICE,
        "blowups": blowups,
        "savings": {"tee3": save_tee3, "short": save_short, "par4": save_p4, "damage": save_damage},
        "plan": plan,
        "clubs": clubs,
        **({"sand": sand} if sand else {}),
        "fullShots": {"n": len(fs), **shots_pct, "max": round(fs[-1]) if fs else None},
        "puttsTracked": any(r.get("playerStrokesGained") is not None for r in stats.get("strokesGainedRatings", []) if r["statShotType"] == "PUTT"),
    }
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1))
    print(f"OK → {OUT}  handicap {hi} · {len(rounds)} rondas · {len(holes)} hoyos con golpe por golpe")


if __name__ == "__main__":
    sys.exit(main())
