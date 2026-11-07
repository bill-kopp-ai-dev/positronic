# Runtime capability qualification

Run `qualify.py` from this directory with an explicit built OCI image and Bun
1.3.14. The fixture creates a private disposable HOME, two project capsules,
local bare Git repositories, executor policies and a Unix proxy that loses the
first publication response after host admission. `late-project` is registered
after the executor starts. VCS and image grants come from the Projects registry;
the fixture does not enumerate repositories or recipes in its policies.

```sh
python3 qualify.py --image sha256:<built-image> --bun /path/to/bun-1.3.14 \
  --auth-file /path/to/existing/opencode/auth.json --model minimax/MiniMax-M3.1-Flash
```

The optional model credential file is mounted read-only, never copied or
printed. Select a model already authorized and connected in that file. The
fixture disables unrelated default authentication plugins and limits provider
selection to the requested provider. These are fixture settings, not product
defaults. Without the credential file, startup is checked and the model proof
is marked pending.

The model session is global, with no registered project selected as its
workspace. Natural language prompts cover discovery of the late registration,
local publication, recovery after loss of the first reply, image build/scan/SBOM,
rescan of an existing image, build of the late project, authorization/removal
guards and a denied ref. Assertions check the real remotes, host receipts and
operation counts. Scans are report-only on minimal scratch images. Containers
and fixture-built images are removed; private evidence remains in the printed
temporary directory. See the active registered-project grants plan for
acceptance and deployment evidence.
