# What broke, and how we got out

**The engine went silent and looked healthy.** The first evaluation asked for proof on 0 of 12,000 orders. No error, just "nothing needed". The training step had overshot, the weights became `NaN`, and `NaN > 0` is false, so every order came out as "ask for nothing". Training now shrinks any step that makes the fit worse and throws on a non-finite weight. `decide()` throws on a bad risk instead of answering. A test holds both in place.

**Structured output made the AI useless.** With a JSON schema enforced, Llama 3.3 answered `{"facts": []}` to every message, including "Parcel mil gaya". It was valid JSON, so nothing failed. Only the labelled set showed it: recall 0%. The same prompt asking for JSON in plain words works. We compared the fixes on ten separate messages, then ran the labelled set. An unusable answer now throws, so the rules take over.

**A security header broke the main button.** `Referrer-Policy: no-referrer` makes browsers send `Origin: null` on form posts, and our own same-site check then refused "Open the demo shop". All HTTP tests passed, because they set the header themselves. A real browser found it on the first click.

**The app gave a false reason.** "First order from this buyer" showed up on a repeat buyer. The model's weight for that input is negative, so *not* being a first order raised the risk, and the label was printed anyway. A reason now has to be true of the order before it is shown.

**The courier's button could stay dead.** Typing the code before the page's script had loaded left the button disabled for good. Forms now read the field itself when submitted.

**Our baseline was a straw man.** "Refuse risky orders" was first compared at the same volume as Saboot, which made it look absurd. It now gets its best cut-off, chosen with hindsight. It still loses, and now that means something.
