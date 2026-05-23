FROM python:3.9

# Working directory set karo
WORKDIR /code

# Sab se pehle pip ko upgrade karo (HF network issues se bachne ke liye)
RUN pip install --no-cache-dir --upgrade pip

# Requirements file ko backend folder se container ke andar copy karo
COPY ./backend/requirements.txt /code/requirements.txt

# Sari libraries ko explicitly install karo
RUN pip install --no-cache-dir -r /code/requirements.txt

# Ab pure backend folder ke contents (main.py, model.pkl) ko copy karo
COPY ./backend /code

# Port 7860 Hugging Face ka standard port hai
EXPOSE 7860

# FastAPI web server ko trigger karo
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "7860"]