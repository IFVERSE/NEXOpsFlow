FROM python:3.13-slim
WORKDIR /worker
COPY seo_worker.py github_push.py ./
USER 65534
CMD ["python", "-u", "seo_worker.py"]
