# Amounts and formulas

The same small language is used everywhere a number is expected: the amount on a resource
connection, a register's formula, a delay's duration.

## Quick reference

| You write | You get |
|---|---|
| `3` | Always 3 |
| `0.5` | Half a unit per step, which adds up to 1 unit every 2 steps |
| `D6` | A six-sided die: a random whole number from 1 to 6 |
| `2D6+1` | Two dice added together, plus 1 |
| `1..4` | A random whole number from 1 to 4, each equally likely |
| `20%` | A 20% chance of moving 1 unit |
| `all` | Everything the source pool holds |
| `Gold * 0.1` | A tenth of the content of the pool named `Gold` |

`20%` and `all` only make sense as the amount of a resource connection. On the outputs of a
random gate, `20%` is the chance that a unit takes that output.

## Fractions add up

Amounts do not have to be whole numbers. A connection labelled `0.25` moves nothing for three
steps and one unit on the fourth. This is the simplest way to make something slow.

## Formulas

Anywhere a number is expected, you can write a calculation.

**Operators**: `+` `-` `*` `/`, `%` (remainder), `^` (power), and parentheses.

**Functions**:

| Function | Result |
|---|---|
| `min(a, b)`, `max(a, b)` | The smaller or larger of two values |
| `floor(x)`, `ceil(x)`, `round(x)` | Round down, up, or to the nearest whole number |
| `abs(x)` | The value without its sign |
| `sqrt(x)`, `pow(x, y)` | Square root, x to the power y |
| `rand(a, b)` | A random number between a and b |
| `random()` | A random number between 0 and 1 |

**Names** you can use:

- **A node's name** gives its current value: a pool's total content, or a register's number.
  Spaces and punctuation become underscores, so a pool called `Gold mine` is written
  `Gold_mine`. The inspector shows the exact name under each node's **Label** field. Upper and
  lower case matter.
- **A variable** you defined in the [diagram settings](./simulation#diagram-settings).
- **`t`**, the current step number, starting at 1.

### Examples

| Formula | Meaning |
|---|---|
| `2 + Farms` | Base income of 2, plus 1 per farm |
| `floor(Gold / 10)` | One unit for every full 10 gold |
| `min(Workers, Tools)` | Limited by whichever is scarcer |
| `base_cost * 1.15 ^ Level` | A price that grows 15% per level, using a variable `base_cost` |
| `max(0, 10 - t)` | Starts at 9 and shrinks to nothing by step 10 |

## Variables

Variables are named constants shared by the whole diagram. Define them once under
**Variables** in the diagram settings, then use the name in any label or formula.

They are worth using for any number you expect to tune. Change `base_cost` in one place and
every connection that mentions it follows.

## When a label is wrong

If Flowcraft cannot understand a label, for example because it mentions a name that does not
exist, a warning count appears in the toolbar and the node or connection is marked. Hover
either one to read the error, such as `Unknown name 'Gol'`.

## Formulas or modifiers?

`2 + Farms` as a connection's amount does the same job as a connection labelled `2` with a
`+1` [modifier](./connections#modifier-change-a-number) from `Farms`. The formula is quicker
to write. The modifier draws the dependency on the diagram, which makes feedback loops visible
to whoever reads it. Use whichever makes your diagram clearer.
