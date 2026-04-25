
import subprocess
import json

def call_llm(prompt):
    result = subprocess.run(
        ["ollama", "run", "llama3"],
        input=prompt,
        text=True,
        capture_output=True
    )
    return result.stdout.strip()

def situation_agent(data):
    return call_llm(
        f"You are a Situation Analysis Agent. Extract key risks.\n{json.dumps(data, indent=2)}"
    )

def planning_agent(situation):
    return call_llm(
        f"You are a Rescue Planning Agent. Create a rescue plan.\n{situation}"
    )

def resource_agent(plan):
    return call_llm(
        f"You are a Resource Allocation Agent. Assign resources.\n{plan}"
    )

def risk_agent(resources):
    return call_llm(
        f"You are a Risk & Ethics Agent. Check safety concerns.\n{resources}"
    )

def command_agent(context):
    return call_llm(
        f"You are the Command Agent. Generate final rescue command.\n{json.dumps(context, indent=2)}"
    )
import subprocess

def call_llm(prompt):
    result = subprocess.run(
        ["ollama", "run", "llama3"],
        input=prompt,
        text=True,
        capture_output=True
    )
    return result.stdout.strip()
