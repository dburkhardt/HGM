<h1 align="center">
   Huxley-Gödel Machine: Human-Level Coding Agent Development by an Approximation of the Optimal Self-Improving Machine
</h1>

<p align="center">
  <img src="./misc/hgm.png" width="40%" height="auto" />
</p> 

Repository for **[Huxley-Gödel Machine](https://arxiv.org/abs/2510.21614)** (HGM), an approximation of the Gödel Machine: the theoretical optimal self-improving machine. HGM makes this concept practical with coding agents that iteratively rewrite themselves, using estimates of the promise of entire subtrees (clades) to decide which self-modifications to expand.

## News

* 🔥 **[02/06]** Congrats! HGM gets oral presentation in ICLR 2026. See you in Brazil 🇧🇷!


## Setup
```bash
# API keys, add to ~/.bashrc
export NVIDIA_API_KEY='...'
```

HGM routes all model calls through NVIDIA inference at
`https://inference-api.nvidia.com/v1`. The supported model aliases are:

```bash
gpt-5.5             # resolves to openai/openai/gpt-5.5
nemotron-3-super    # resolves to nvidia/nvidia/nemotron-3-super-v3
```

```bash
# Verify that Docker is properly configured in your environment.
docker run hello-world
 
# If a permission error occurs, add the user to the Docker group
sudo usermod -aG docker $USER
newgrp docker
```

```bash
# Install dependencies
conda create -n hgm python=3.10
conda activate hgm
pip install -r requirements.txt
```

```bash
# Clone SWE-bench
cd swe_bench
git clone https://github.com/princeton-nlp/SWE-bench.git
cd SWE-bench
git checkout dc4c087c2b9e4cefebf2e3d201d27e36
pip install -e .
cd ../../

# Prepare Polyglot
# Make sure git is properly configured in your environment with username and email
python -m polyglot.prepare_polyglot_dataset
```

## Running the HGM
```bash
./run.sh
```

Each run writes a worker-control file at
`output_hgm/<run>/control/workers.json` with default contents like:

```json
{"max_workers": 4}
```

HGM polls this file while the run is active. Increasing `max_workers` allows
more new HGM and evaluation tasks to start. Decreasing it does not stop or kill
in-flight work; it only prevents new launches until active work drops below the
new limit. Invalid, missing, or non-positive values are ignored and the previous
valid limit remains in use.

Use an atomic replace when changing workers:

```bash
printf '{"max_workers": 12}\n' > output_hgm/<run>/control/workers.json.tmp
mv output_hgm/<run>/control/workers.json.tmp output_hgm/<run>/control/workers.json
```

## NVIDIA Rollout Archive

For the budgeted NVIDIA variant, use GPT-5.5 for meta decisions and Nemotron 3
Super for downstream SWE-bench evaluation:

```bash
python3 scripts/hgm_nvidia_rollout.py run \
  --stage smoke:20:1 \
  --stage trend_a:200:4 \
  --stage trend_b:200:4 \
  --max-billable-usd 900
```

The rollout script creates `archives/hgm_nvidia_rollout_<timestamp>/`, copies
each HGM output directory, snapshots config/git/env/model aliases, records live
endpoint canaries, writes `reports/performance_over_time.csv` and
`reports/token_cost_ledger.csv`, builds `manifest.json`, verifies SHA256s, and
packages the same archive as `.tar.gz`.

To archive an existing run directory without launching new evaluations:

```bash
python3 scripts/hgm_nvidia_rollout.py archive \
  --archive-dir archives/hgm_nvidia_rollout_manual \
  --run-dir output_hgm/<run_id>

python3 scripts/hgm_nvidia_rollout.py verify \
  --archive-dir archives/hgm_nvidia_rollout_manual
```

## Safety Consideration
> [!WARNING]  
> This repository involves executing untrusted, model-generated code. We strongly advise users to be aware of the associated safety risks. While it is highly unlikely that such code will perform overtly malicious actions under our current settings and with the models we use, it may still behave destructively due to limitations in model capability or alignment. By using this repository, you acknowledge and accept these risks.

## Acknowledgement

The code in this repository is built upon the code from the [Darwin-Gödel Machine](https://github.com/jennyzzt/dgm/tree/main). We thank the authors for making their code publicly available. The evaluation framework implementations are based on the [SWE-bench](https://github.com/swe-bench/SWE-bench) and [polyglot-benchmark](https://github.com/Aider-AI/polyglot-benchmark) repositories.

## Reference

```bash
@misc{wang2025huxleygodelmachinehumanlevelcoding,
      title={Huxley-G\"odel Machine: Human-Level Coding Agent Development by an Approximation of the Optimal Self-Improving Machine}, 
      author={Wenyi Wang and Piotr Piękos and Li Nanbo and Firas Laakom and Yimeng Chen and Mateusz Ostaszewski and Mingchen Zhuge and Jürgen Schmidhuber},
      year={2025},
      eprint={2510.21614},
      archivePrefix={arXiv},
      primaryClass={cs.AI},
      url={https://arxiv.org/abs/2510.21614}, 
}
```
