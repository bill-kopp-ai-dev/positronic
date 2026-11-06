# Runtime capability qualification

Run `qualify.py` from this directory with an explicit built OCI image and Bun
1.3.14. The fixture creates a private disposable HOME, project capsule, local
bare Git repository, executor policies and a Unix proxy that loses the first
publication response after host admission. It never uses production VCS grants.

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

Natural language prompts cover discovery, local publication, recovery after
loss of the first reply, image build/scan/SBOM and a denied ref. Assertions check
the real remote and receipts and ensure publication/build are submitted once.
The scan is explicitly report-only on a minimal scratch image. Containers and
fixture-built images are removed; private evidence remains in the printed
temporary directory. See the active capability discovery plan for acceptance
and deployment evidence.
