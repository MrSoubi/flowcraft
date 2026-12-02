# Connections

There are two kinds of connection. **Resource connections** move resources between nodes.
**State connections** move nothing: they let one node's value influence another part of the
diagram.

Choose which kind you draw with the **Resource / State** switch at the top of the canvas, or
press `R` or `S`. Then hover a node and drag its blue dot onto another node.

## Resource connections

A resource connection is a solid arrow. Its label says how many units move each time the
node at one end acts.

| Setting | Meaning |
|---|---|
| **Amount per activation** | How many units move. A number, a dice roll, a chance or a formula; see [Amounts and formulas](./formulas). |
| **Color** | Only resources of this color move along the connection. |
| **Every N steps** | The connection only carries resources every N steps. Shown as `/N` on the label. |

Double-click a label to edit the amount without going to the inspector.

On the outputs of a **gate**, the label is not an amount but a share: a weight for a
deterministic gate, a probability for a random one.

## State connections

A state connection is a dashed arrow. It reads the value of the node it starts from: a pool's
content or a register's number. What it does with that value depends on its **Role**.

### Modifier: change a number

A modifier adds `factor × source value` to something else. Its label is the factor, such as
`+1` or `-0.5`.

- **Pointed at a register**, it adds to the register's value.
- **Dropped on a resource connection's label**, it adds to that connection's amount.

The second form is the heart of most economies. Take an income connection labelled `1` and a
pool called `Farms`. Draw a state connection from `Farms` and drop it on the income label,
with factor `+1`. The income is now `1 + Farms`: every farm adds one gold per step.

::: tip Dropping on a connection
With the state tool active, drag from the source node and release over the *label* of the
resource connection you want to change, not over a node.
:::

### Trigger: make something else happen

A trigger fires its target whenever its source acts successfully, in the same step. It is shown
with a `*` label.

Use triggers to chain actions: when the player buys an upgrade, also draw a card; when a
converter finishes, end the run.

A node *succeeds* when everything it asked for moved, and at least one unit moved. A purchase
that the player cannot afford does not succeed, so it triggers nothing.

### Activator: allow or block

An activator sets a condition on its source. The target can only act while the condition is
true. Its label is the condition.

| Condition | True when the source value is |
|---|---|
| `>=5` | 5 or more |
| `>3` | more than 3 |
| `<3` | less than 3 |
| `<=3` | 3 or less |
| `==0` | exactly 0 |
| `!=2` | anything but 2 |
| `3..7` | between 3 and 7 inclusive |

Use activators to gate actions (`Barracks >= 1` before training soldiers) and to define
endings: activators pointing at an **End** node are its win or lose condition. If a node has
several activators, all of them must be true.

### Read color

A state connection normally reads a pool's total. Set **Read color** to read only one color
of a multi-color pool.

## Removing a connection

Select it and press `Delete`, or right-click it and choose **Delete connection**.
