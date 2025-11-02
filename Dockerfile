FROM node:20

# Install Redis
RUN apt-get update && apt-get install -y redis-server && rm -rf /var/lib/apt/lists/*

# Create app directory
WORKDIR /usr/src/app

# Copy package files
COPY package*.json ./

# Install dependencies
RUN npm ci --only=production

# Copy application code
COPY redirect.js .

# Create startup script
RUN echo '#!/bin/bash\n\
redis-server --daemonize yes\n\
echo "Redis started"\n\
node redirect.js' > /usr/src/app/start.sh && chmod +x /usr/src/app/start.sh

# Expose the application port
EXPOSE 8000

# Start both Redis and the application
CMD ["/usr/src/app/start.sh"]
