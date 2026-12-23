from utils.intent_rules import detect_workflow

query = "tell me latest news about OpenAi"

print(detect_workflow(query))