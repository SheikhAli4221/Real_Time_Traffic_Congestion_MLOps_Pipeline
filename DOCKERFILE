FROM python:3.9

# Working directory set karo
WORKDIR /code

# Requirements ko copy karo jo backend folder mein hain aur install karo
COPY ./backend/requirements.txt /code/requirements.txt
RUN pip install --no-cache-dir --upgrade -r /code/requirements.txt

# Pure backend folder ke contents ko /code ke andar copy karo
COPY ./backend /code

# Port 7860 Hugging Face ka mandatory standard port hai
EXPOSE 7860

# FastAPI ko chalane ki command (Hugging Face par app.py ya main.py chalane ke liye)
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "7860"]