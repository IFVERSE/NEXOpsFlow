FROM python:3.13-slim
WORKDIR /worker
COPY worker-requirements.txt ./
RUN pip install --no-cache-dir -r worker-requirements.txt
COPY seo_checks.py seo_worker.py github_push.py engine.py hosted_worker.py workspace_api.py website_ownership.py ./
COPY intelligence/nexops/ ./intelligence/nexops/
USER 65534
CMD ["python", "-m", "uvicorn", "workspace_api:app", "--host", "0.0.0.0", "--port", "8080", "--no-access-log"]
