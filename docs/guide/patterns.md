# Patterns

Most game economies are built from a handful of recurring shapes. Each one below is available
as a template in the left panel: click it to insert a working copy, press **Play**, then
change it.

## Income and spending

*Template: Basic economy*

```
Income ──2──▶ Gold ──5──▶ Spend (interactive)
               ┆
             >=50
               ▼
              Rich (end)
```

A source feeds a pool; an interactive drain lets the player spend from it; an end node
watches the pool. This is the skeleton of any resource the player earns and uses.

**Things to try:** give `Gold` a capacity, or make the income `D4` to add luck.

## Engine building (positive feedback)

*Template: Engine building*

```
Income ──1──▶ Gold ──5──▶ Buy farm ──1──▶ Farms
         ▲                                  ┆
         └┄┄┄┄┄┄┄┄┄┄┄┄ +1 ┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┘
```

`Buy farm` is a converter set to **All or nothing**: it turns 5 gold into 1 farm, or does
nothing. A modifier from `Farms` is dropped on the income connection, so each farm raises
income by 1.

The more you have, the faster you get more. Run a batch and look at the curve bend upward.
Feedback like this makes games snowball, so it usually needs a counterweight.

**Things to try:** make the price rise with each purchase by labelling the cost
`5 + Farms * 2`.

## Production chain

*Template: Production chain*

```
Forest ─2▶ Wood ─3▶ Saw ─1▶ Planks ─4▶ Build ─1▶ Houses ┄ >=5 ┄▶ Town (end)
```

Converters in a row turn a raw resource into a refined one, then into a goal. Each converter
waits until it has collected all of its inputs.

Chains are good for finding bottlenecks. Show `Wood` and `Planks` in the charts: the pool that
keeps growing sits in front of the slowest stage.

## Loot table

*Template: Loot table*

```
                      ┌─70%─▶ Common
Open chest ─1▶ Roll ──┼─25%─▶ Rare
                      └──5%─▶ Epic
```

`Roll` is a **random gate**. Each unit that arrives leaves by exactly one output, chosen by
the percentages.

Run a batch of 500 to see how widely the number of epics varies between players. The band on
the batch chart shows the spread from unlucky to lucky.

## Build queue

*Template: Build queue*

```
Gold mine ─1▶ Gold ─3▶ Train ─1▶ Barracks (queue, 3) ─1▶ Army
```

`Train` charges 3 gold and puts a unit in the queue. The queue releases one unit every 3
steps, no matter how many are waiting. Replace it with a **delay** and every unit would take
3 steps independently instead.

## Trade

*Template: Trade*

```
Alice (red) ══▶ Market ◀══ Bob (blue)
```

`Alice` holds red resources and `Bob` holds blue ones. The `Market` is a **trader**: when
clicked, it takes 2 red from Alice and 1 blue from Bob, then sends each color along the output
of the same color, so the red goes to Bob and the blue to Alice.

The exchange only happens if both sides can pay.

## Player knob

*Template: Player knob*

`Tax` is an **interactive register**: a number the player sets with `−` and `+`, between 0
and 5. Two modifiers read it. One raises the gold flowing into `Treasury`, the other raises
the flow into `Unrest`, a quarter as fast.

Use this for any continuous choice the player makes: a tax rate, a production slider, a
difficulty setting. During a batch run the knob keeps its starting value, so run one batch
per setting and [compare the snapshots](./analysis#comparing-two-versions).

## Negative feedback

There is no template for this one, but you will want it. To stop a snowball, make success
more expensive:

- An **upkeep** drain whose amount grows with what the player owns (`Army * 0.5`).
- A **capacity** on a pool, so income is wasted when the player hoards.
- An **activator** that switches a source off above a threshold (`<100`).
