#!/usr/bin/env python3
"""
Independent reference implementation of the baccarat solver.

The point of this file is that it is *not* a translation of the TypeScript. It
was written from the drawing rules directly, with a different loop structure
(recursive, weight carried down) and a different output representation, so that
agreement between the two is evidence about the rules rather than evidence that
the same typo was made twice. Every baccarat implementation goes wrong in the
banker's third-card tableau; two independently-written enumerations landing on
the same 400 numbers to machine precision is the only cheap way to find out.

Usage:
    python3 reference/solver.py > reference/golden.json

The TypeScript test suite loads the emitted fixture and demands agreement to
1e-12, which is floating-point noise rather than a tolerance.
"""

import json
import sys
from fractions import Fraction

# Rank classes: index 0 is the zero-value class (10/J/Q/K), 1..9 are A..9.
DECK = [16, 4, 4, 4, 4, 4, 4, 4, 4, 4]


def banker_draws(banker_total, player_third):
    """Banker's tableau when the player took a third card of value `player_third`."""
    if banker_total <= 2:
        return True
    if banker_total == 3:
        return player_third != 8
    if banker_total == 4:
        return 2 <= player_third <= 7
    if banker_total == 5:
        return 4 <= player_third <= 7
    if banker_total == 6:
        return player_third in (6, 7)
    return False


def solve(counts, exact=False):
    """
    Return {(player_total, banker_total, player_cards, banker_cards): probability}.

    With exact=True the weights are Fractions and the result is the exact
    rational probability. That is slow (minutes) but it settles any argument
    about floating-point drift, so it is available behind a flag.
    """
    one = Fraction(1) if exact else 1.0
    counts = list(counts)
    dist = {}

    def add(key, w):
        dist[key] = dist.get(key, one * 0) + w

    def draw(rank, weight, remaining):
        """Weight after drawing `rank` from a shoe with `remaining` cards left."""
        if exact:
            return weight * Fraction(counts[rank], remaining)
        return weight * (counts[rank] / remaining)

    n = sum(counts)

    def third_cards(player_total, banker_total, weight, drawn):
        """Resolve everything after the first four cards."""
        remaining = n - drawn

        if player_total >= 8 or banker_total >= 8:
            add((player_total, banker_total, 2, 2), weight)
            return

        if player_total <= 5:
            for p3 in range(10):
                if counts[p3] == 0:
                    continue
                w5 = draw(p3, weight, remaining)
                counts[p3] -= 1
                pt = (player_total + p3) % 10
                if banker_draws(banker_total, p3):
                    for b3 in range(10):
                        if counts[b3] == 0:
                            continue
                        add((pt, (banker_total + b3) % 10, 3, 3), draw(b3, w5, remaining - 1))
                else:
                    add((pt, banker_total, 3, 2), w5)
                counts[p3] += 1
        elif banker_total <= 5:
            for b3 in range(10):
                if counts[b3] == 0:
                    continue
                add((player_total, (banker_total + b3) % 10, 2, 3), draw(b3, weight, remaining))
        else:
            add((player_total, banker_total, 2, 2), weight)

    # First four cards. The weight of an ordered sequence drawn without
    # replacement is a product of falling factorials, which is invariant under
    # permutation, so dealing p,p,b,b and dealing p,b,p,b give identical
    # weights and we take the simpler loop order.
    for p1 in range(10):
        if counts[p1] == 0:
            continue
        w1 = draw(p1, one, n)
        counts[p1] -= 1
        for p2 in range(10):
            if counts[p2] == 0:
                continue
            w2 = draw(p2, w1, n - 1)
            counts[p2] -= 1
            pt = (p1 + p2) % 10
            for b1 in range(10):
                if counts[b1] == 0:
                    continue
                w3 = draw(b1, w2, n - 2)
                counts[b1] -= 1
                for b2 in range(10):
                    if counts[b2] == 0:
                        continue
                    w4 = draw(b2, w3, n - 3)
                    counts[b2] -= 1
                    third_cards(pt, (b1 + b2) % 10, w4, 4)
                    counts[b2] += 1
                counts[b1] += 1
            counts[p2] += 1
        counts[p1] += 1

    return dist


def summarise(dist):
    banker = player = tie = 0.0
    for (pt, bt, _pc, _bc), p in dist.items():
        p = float(p)
        if bt > pt:
            banker += p
        elif pt > bt:
            player += p
        else:
            tie += p
    return banker, player, tie


def main():
    decks = 8
    counts = [c * decks for c in DECK]
    dist = solve(counts)

    banker, player, tie = summarise(dist)
    total = sum(float(v) for v in dist.values())

    # Sanity, printed to stderr so the fixture on stdout stays clean.
    print(f"total mass      {total!r}", file=sys.stderr)
    print(f"P(banker)       {banker:.9f}", file=sys.stderr)
    print(f"P(player)       {player:.9f}", file=sys.stderr)
    print(f"P(tie)          {tie:.9f}", file=sys.stderr)
    d7 = sum(
        float(p) for (pt, bt, _pc, bc), p in dist.items() if bt > pt and bc == 3 and bt == 7
    )
    p8 = sum(
        float(p) for (pt, bt, pc, _bc), p in dist.items() if pt > bt and pc == 3 and pt == 8
    )
    print(f"P(dragon 7)     {d7:.9f}   edge {1 - 41 * d7:.6f}", file=sys.stderr)
    print(f"P(panda 8)      {p8:.9f}   edge {1 - 26 * p8:.6f}", file=sys.stderr)

    # Emit in the same 400-cell index space the TypeScript uses:
    #   ((pt * 10 + bt) * 2 + (pc - 2)) * 2 + (bc - 2)
    cells = {}
    for (pt, bt, pc, bc), p in dist.items():
        idx = ((pt * 10 + bt) * 2 + (pc - 2)) * 2 + (bc - 2)
        cells[str(idx)] = float(p)

    json.dump(
        {
            "generator": "reference/solver.py",
            "decks": decks,
            "winProbabilities": {"banker": banker, "player": player, "tie": tie},
            "cells": cells,
        },
        sys.stdout,
        indent=1,
        sort_keys=True,
    )
    sys.stdout.write("\n")


if __name__ == "__main__":
    main()
