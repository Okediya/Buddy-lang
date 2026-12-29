# Your first four Buddy programs

[Open the playground](https://getbuddyai.app/buddy-lang/#playground) in a modern browser. You can try every lesson without an account. Each tab keeps its edits until you reload or close the page. Download the source to keep a copy. **Copy link** puts the source in the URL. Only share code you want other people to read.

## 1. Make a game with a fox

Choose **3D scene**, paste these lines into the editor and press **Run**.

```text
world "Meadow" angle 20 pitch 24
island "Ground"
fox "Pip" at 0 0 1
tree at -2 0 -1
coin at 2 1 1 motion spin action collect
```

Drag the background to look around. Click the coin to collect it. Each line adds an object. The numbers after `at` set its position along X, Y and Z. Increase the second number on the coin line to lift it above the ground.

Add `action player` after `fox "Pip" at 0 0 1`. Run again and tap near the coin to send Pip toward it. Try `game.buddy` for a larger level.

**Debugging exercise** — Type `colro` instead of `color` on a tree line. Click the diagnostic below the editor to find the mistake. Fix the line to read `tree at -2 0 -1 color #16aa65`.

**Try a larger scene.** [Open ROVE 01](https://getbuddyai.app/buddy-lang/#rove-01) and select **Ember** under the car. Watch the color change on the lines with `group "paint"`. To give the hood its own finish, remove `group "paint"` from the `box "Hood"` line and press **Run**. Choose another swatch. The hood keeps its color. Use **Download source** to save your [Buddy program](examples/rove-01.buddy).

## 2. Give a web app memory

Choose **Web app**. Replace the editor text and press **Run**.

```text
app "Score" description "Keep track of points."
state points: number = 0
fn double(n: number): number = n * 2
heading "Points " + str(points)
text "Double points " + str(double(points))
button "Add one", add
on add
  set points = points + 1
end
```

Click **Add one** twice. You should see 2 points and 4 double points. The state holds the score between clicks. The function computes a new value each time the view renders. Running the whole program again resets the state.

Open `counter.buddy` from the example menu, or reset it if you edited that starter. Change `range(3)` to `range(4)`. Each iteration renders a card through `use Card(i)`. Resize your browser and watch the grid reflow. For host-granted APIs and a SQLite example, see [Apps](APPS.md).

## 3. Train a classifier and reuse it

Choose **ML model** and `xor.buddy`. The four `sample` rows label two switches. The answer is 1 when exactly one switch is on.

1. The starter trains in your browser. Watch the loss curve and check the number of rows.
2. Enter `1, 0` and press **Predict**. Expect class 1. Try `1, 1` and expect class 0.
3. Select **Save model JSON** to download the weights as `xor.json`. Download the source as `xor.buddy` too.
4. To reuse the result, open a terminal in the folder containing both files. With Node.js 22.13 or newer, run the commands below.

```sh
npm install buddy-lang
npx buddy check xor.buddy
npx buddy predict xor.json '[1,0]'
npx buddy train xor.buddy > retrained.json
```

The four rows cover all possible binary inputs. Success here shows that the model learned those rows. Choose `iris.buddy` to see predictions scored on separate test data. For a CNN or a transformer, choose **PyTorch** to inspect shapes and download the program. Follow [the Python guide](AI.md#pytorch) to train it.

## 4. Paint a sunset

Open [2D art](https://getbuddyai.app/buddy-lang/#painting). The first line sets the size, ground color and grain. A `layer` groups marks. Each `dab` adds or subtracts color around one point.

1. Find `layer "Sun" strength 1`. Change `1` to `0.25` and press **Run**.
2. Set `grain 5` to `grain 0` on the first line. Run again and select **Save PNG**.
3. Select `light.buddy` to start with just three marks. The first two numbers after `dab` move a mark right and down.

[Replay Mona Lisa](https://getbuddyai.app/buddy-lang/mona-lisa/) to see a full portrait built from marks fitted to a museum scan. Under **View code**, choose a layer or download the complete source. Run that large example with the [local CLI](PAINTING.md).

## Ask an agent for a change

Choose **3D scene** and **Connect AI**. Under **API provider**, select a provider and available model or enter a trusted HTTPS Chat Completions URL. Use a restricted, short-lived key if possible. Your provider can charge you. Only use endpoints that support browser requests from the playground.

Try this prompt with **Include current editor source** enabled.

> Keep my island and fox. Add two gold coins at different heights. Let me collect each one.

The browser sends the prompt, syntax guide, model name, key and any included source straight to that provider. The key stays in the tab until you clear it, change providers or leave. Keep secrets out of your source. If the provider blocks browser traffic, use a local [MCP agent](AGENTS.md#pair-with-the-playground) instead.

Check the proposed lines and diagnostics. Choose **Apply to editor**, review your changes, then press **Run**. You can undo the AI edit or discard a draft. A successful syntax check cannot tell you whether the result matches your intent.
