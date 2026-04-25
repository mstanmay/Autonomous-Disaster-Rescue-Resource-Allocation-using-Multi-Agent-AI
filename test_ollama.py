import subprocess

prompt = "Say hello in one short sentence."

result = subprocess.run(
    ["ollama", "run", "llama3"],
    input=prompt,
    text=True,
    capture_output=True
)

print("STDOUT:")
print(result.stdout)

print("\nSTDERR:")
print(result.stderr)


