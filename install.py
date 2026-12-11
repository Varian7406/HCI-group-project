import subprocess

subprocess.run(["python3", "-m", "venv", ".venv"])
subprocess.run([".venv\Scripts\python", "-m", "pip","install","-r","requirements-dev.txt"])
subprocess.run([".venv\Scripts\python","tools/serve.py"])


