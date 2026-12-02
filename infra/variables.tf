variable "project" {
  description = "Name prefix for every resource created by this stack."
  type        = string
  default     = "pr-reviewer"
}

variable "environment" {
  description = "Environment name, used in tags and resource names."
  type        = string
  default     = "prod"
}

variable "region" {
  description = "AWS region."
  type        = string
  default     = "us-east-1"
}

variable "vpc_cidr" {
  description = "CIDR block for the VPC."
  type        = string
  default     = "10.42.0.0/16"
}

variable "cluster_version" {
  description = "Kubernetes version for the EKS control plane."
  type        = string
  default     = "1.31"
}

variable "node_instance_types" {
  description = "Instance types for the managed node group."
  type        = list(string)
  default     = ["t3.medium"]
}

variable "node_desired_size" {
  description = "Desired number of worker nodes."
  type        = number
  default     = 2
}

variable "github_repository" {
  description = "owner/repo allowed to assume the deploy role through OIDC."
  type        = string
  default     = "ronerog/pr-reviewer-aws"
}

variable "kubernetes_namespace" {
  description = "Namespace the application runs in."
  type        = string
  default     = "pr-reviewer"
}
